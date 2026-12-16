import test from 'node:test';
import assert from 'node:assert/strict';
import { liveEvents, timetableBounds, positionCourses } from '../mockups/klar-varianten/assets/data/school-events.js';
import { normalizeTimetable } from './webuntis-api.mjs';
import { subjectPresentation } from '../mockups/klar-varianten/assets/data/subjects.js';

const days = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'];
const practice = { date: days[0], start: '07:00', end: '17:05', subject: 'Unterricht', info: 'Werkstattpraktikum', cancelled: false };
const cancelled = (start, end, subject = 'Biologie') => ({ date: days[0], start, end, subject, cancelled: true });

test('legacy response recovers one active practice and separate cancellations from a shared grid cell', () => {
  const alternatives = [practice, cancelled('07:50', '08:35'), cancelled('08:35', '09:20', 'Chemie')].map(({ date, ...e }) => e);
  const cell = { date: days[0], subject: '3 parallele Kurse', alternatives };
  const result = liveEvents({ lessons: [[cell], [cell]], periods: [] });
  assert.equal(result.length, 3);
  assert.equal(result.filter(e => !e.cancelled).length, 1);
  assert.equal(result[0].title, 'Werkstattpraktikum');
  assert.deepEqual(result.map(e => [e.start, e.end]), [['07:00', '17:05'], ['07:50', '08:35'], ['08:35', '09:20']]);
  assert.deepEqual(result.map(e => e.index), [0, 1, 2]);
});

test('actual bridge normalization preserves practice duration and each cancelled subject', () => {
  const raw = [
    { date: 20261207, startTime: 700, endTime: 1705, lstext: 'Werkstattpraktikum', code: 'irregular' },
    { date: 20261207, startTime: 750, endTime: 835, su: [{ longname: 'Biologie' }], code: 'cancelled' },
    { date: 20261207, startTime: 835, endTime: 920, su: [{ longname: 'Chemie' }], code: 'cancelled' }
  ];
  for (const timegrid of [[], [{ timeUnits: [{ name: '1', startTime: 750, endTime: 835 }, { name: '2', startTime: 835, endTime: 920 }] }]]) {
    const result = liveEvents(normalizeTimetable(raw, { timegrid }, days, 'merian'));
    assert.equal(result.length, 3);
    assert.equal(result[0].title, 'Werkstattpraktikum');
    assert.equal(result[0].start, '07:00');
    assert.equal(result[0].end, '17:05');
    assert.deepEqual(result.filter(e => e.cancelled).map(e => e.title), ['Biologie', 'Chemie']);
  }
});

test('cancelled courses appear to the right of the active practice at their real times', () => {
  const events = liveEvents({ events: [cancelled('07:50', '08:35'), practice, cancelled('08:35', '09:20', 'Chemie')] });
  const bounds = timetableBounds(events), layout = positionCourses(events, bounds);
  const active = layout.find(e => !e.cancelled), losses = layout.filter(e => e.cancelled);
  assert.equal(bounds.from, 420); assert.equal(bounds.to, 1025);
  assert.equal(bounds.ticks.at(-1), 1025);
  assert.equal(active.top, 0); assert.equal(active.height, 100); assert.equal(active.left, 0);
  assert.ok(losses.every(e => e.left >= active.left + active.width && e.width < active.width));
  assert.equal(losses[0].left, losses[1].left);
  assert.ok(Math.abs(losses[0].top - 50 / 605 * 100) < 1e-9);
  assert.ok(Math.abs(losses[0].height - 45 / 605 * 100) < 1e-9);
  const onlyActive = positionCourses(events.filter(e => !e.cancelled), bounds);
  assert.equal(onlyActive[0].width, 100);
});

test('overlapping courses never occupy the same horizontal and vertical area', () => {
  const events = [
    practice, cancelled('08:00', '09:00'), cancelled('08:30', '10:00', 'Chemie'),
    { ...practice, subject: 'Projekt', info: '', start: '12:00', end: '14:00' }
  ];
  const layout = positionCourses(liveEvents({ events }), timetableBounds(events));
  layout.forEach((a, i) => layout.slice(i + 1).forEach(b => {
    if (a.start < b.end && a.end > b.start) assert.ok(a.left + a.width <= b.left + 1e-9 || b.left + b.width <= a.left + 1e-9);
  }));
});

test('empty and malformed entries do not produce invalid geometry; distinct dates and statuses remain separate', () => {
  assert.deepEqual(liveEvents({}), []);
  assert.equal(timetableBounds([]).to - timetableBounds([]).from, 480);
  const events = liveEvents({ events: [practice, { ...practice, date: days[1] }, { ...practice, cancelled: true }, { ...practice, start: '' }, { ...practice, end: '06:00' }] });
  assert.equal(events.length, 3);
});

test('subject aliases use short labels and the same subject identity and color', () => {
  for (const [full, label] of [
    ['Lernbereich Gesellschaftswissenschaften', 'GeWi'],
    ['Informationstechnischer Grundkurs (ITG)', 'ITG'],
    ['Klassenlehrer- bzw. Tutorenstunde', 'KL / TuT'],
    ['Bildende Kunst', 'Kunst'],
    ['Sonderpädagogische Förderung', 'Förderung']
  ]) {
    assert.equal(subjectPresentation(full).label, label);
    assert.equal(subjectPresentation(full).key, subjectPresentation(label).key);
    assert.equal(subjectPresentation(full).color, subjectPresentation(label).color);
  }
  assert.equal(subjectPresentation('Mathematik').color, 'blue');
  assert.equal(subjectPresentation('Sport/Theorie').color, subjectPresentation('Sport').color);
  assert.notEqual(subjectPresentation('Sport/Theorie').key, subjectPresentation('Sport').key);
  assert.equal(subjectPresentation('Projekt <A>').label, 'Projekt <A>');
});

test('simultaneous split lessons merge once and retain each room, teacher, group and change', () => {
  const first = { date: days[0], start: '12:55', end: '13:40', subject: 'Spanisch', room: 'R1', teacher: 'Lehrkraft A', group: 'Gruppe A' };
  const second = { ...first, room: 'R2', teacher: 'Lehrkraft B', group: 'Gruppe B', changed: true, info: 'Raumänderung' };
  const input = { events: [first, second, first] }, original = JSON.stringify(input);
  const events = liveEvents(input);
  assert.equal(events.length, 1);
  assert.equal(events[0].parts.length, 2);
  assert.deepEqual(events[0].parts.map(e => [e.room, e.teacher, e.group]), [['R1', 'Lehrkraft A', 'Gruppe A'], ['R2', 'Lehrkraft B', 'Gruppe B']]);
  assert.equal(events[0].changed, true);
  assert.equal(events[0].room, 'R1 / R2');
  assert.equal(positionCourses(events, timetableBounds(events))[0].width, 100);
  assert.equal(JSON.stringify(input), original);
});

test('same-time aliases merge; different subjects, times, dates and cancellation statuses remain separate', () => {
  const base = { date: days[0], start: '08:00', end: '08:45', subject: 'Lernbereich Gesellschaftswissenschaften', room: 'R1' };
  assert.equal(liveEvents({ events: [base, { ...base, subject: 'GeWi', room: 'R2' }] }).length, 1);
  const events = liveEvents({ events: [
    base,
    { ...base, subject: 'Mathematik' },
    { ...base, start: '08:45', end: '09:30' },
    { ...base, date: days[1] },
    { ...base, cancelled: true }
  ] });
  assert.equal(events.length, 5);
  assert.ok(events.every(e => !e.parts));
  const special = liveEvents({ events: [practice, { ...practice, info: 'Projekttag' }] });
  assert.equal(special.length, 2);
});
