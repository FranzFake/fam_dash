import { subjectPresentation } from './subjects.js';

export function usedTimetableSubjects(timetables = {}, previous = [], additions = []) {
  const used = new Map();
  const names = [...previous, ...Object.values(timetables).flatMap(plan => (plan.lessons || []).flatMap(row => row.map(lesson => lesson.subject))), ...additions];
  for (const name of names) {
    if (typeof name !== 'string' || !name.trim()) continue;
    const subject = subjectPresentation(name);
    if (!used.has(subject.key)) used.set(subject.key, subject.label);
  }
  return [...used.values()].sort((a, b) => a.localeCompare(b, 'de', {sensitivity:'base',numeric:true}));
}
