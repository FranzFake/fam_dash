// Pure adapter, also understands the earlier bridge response without ending its live session.
import { subjectPresentation } from './subjects.js';
export const minuteOf = time => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };
export const clockAt = minute => String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
export function liveEvents(plan) {
  const source = Array.isArray(plan.events) ? plan.events : (plan.lessons || []).flatMap((row, rowIndex) => row.flatMap(cell => {
    const period = (plan.periods || []).filter(p => !p.break)[rowIndex];
    return (cell.alternatives || [cell]).filter(e => e.subject).map(e => ({ ...e, date: e.date || cell.date, start: e.start || period?.start, end: e.end || period?.end }));
  }));
  const events = new Map();
  source.forEach(event => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(event.date || '') || !/^\d{2}:\d{2}$/.test(event.start || '') || !/^\d{2}:\d{2}$/.test(event.end || '') || event.end <= event.start) return;
    const description = String(event.info || '').split(/\n| \/ /).map(x => x.trim()).find(x => x && x !== '-');
    const title = event.title || (event.subject && event.subject !== 'Unterricht' ? event.subject : event.activityType && event.activityType !== 'Unterricht' ? event.activityType : description || 'Unterricht');
    const value = { ...event, title, cancelled: !!event.cancelled };
    const key = JSON.stringify([value.date, value.start, value.end, value.title, value.room || '', value.teacher || '', value.group || '', value.cancelled, !!value.changed]);
    if (!events.has(key)) events.set(key, value);
  });
  // Only equal subjects with exactly equal times and cancellation status merge.
  // Keep every group's original details; an active and a cancelled course stay separate.
  const groups = new Map();
  events.forEach(event => {
    const key = JSON.stringify([event.date, event.start, event.end, subjectPresentation(event.title).key, event.cancelled]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(event);
  });
  const merged = [...groups.values()].map(parts => {
    if (parts.length === 1) return parts[0];
    const join = field => [...new Set(parts.map(e => e[field]).filter(Boolean))].join(' / ');
    return { ...parts[0], parts, room: join('room'), teacher: join('teacher'), group: join('group'), info: join('info'), changed: parts.some(e => e.changed), irregular: parts.some(e => e.irregular) };
  });
  return merged.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start) || Number(a.cancelled) - Number(b.cancelled)).map((event, index) => ({ ...event, index }));
}
export function timetableBounds(events) {
  if (!events.length) return { from: 8 * 60, to: 16 * 60, ticks: [] };
  const from = Math.min(...events.map(e => minuteOf(e.start))), to = Math.max(from + 60, ...events.map(e => minuteOf(e.end)));
  const ticks = [from];
  for (let tick = Math.ceil((from + 1) / 60) * 60; tick < to - 25; tick += 60) if (tick - ticks.at(-1) >= 25) ticks.push(tick);
  ticks.push(to);
  return { from, to, ticks };
}
export function positionCourses(events, bounds) {
  const sorted = [...events].sort((a, b) => a.start.localeCompare(b.start) || Number(a.cancelled) - Number(b.cancelled));
  const clusters = []; let cluster = [], end = '';
  sorted.forEach(event => {
    if (cluster.length && event.start >= end) { clusters.push(cluster); cluster = []; end = ''; }
    cluster.push(event); if (event.end > end) end = event.end;
  });
  if (cluster.length) clusters.push(cluster);
  return clusters.flatMap(group => {
    const lanes = [], placed = [];
    // Active courses own the left lanes. Cancelled courses retain their original times beside them.
    [...group].sort((a, b) => Number(a.cancelled) - Number(b.cancelled) || a.start.localeCompare(b.start)).forEach(event => {
      let lane = lanes.findIndex(items => items.every(e => event.start >= e.end || event.end <= e.start));
      if (lane < 0) { lane = lanes.length; lanes.push([]); }
      lanes[lane].push(event); placed.push({ event, lane });
    });
    const weights = lanes.map(items => items.some(e => !e.cancelled && minuteOf(e.end) - minuteOf(e.start) > 120) ? 1.35 : 1);
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    return placed.map(({ event, lane }) => ({ ...event, left: weights.slice(0, lane).reduce((sum, weight) => sum + weight, 0) / total * 100, width: weights[lane] / total * 100, top: (minuteOf(event.start) - bounds.from) / (bounds.to - bounds.from) * 100, height: (minuteOf(event.end) - minuteOf(event.start)) / (bounds.to - bounds.from) * 100 }));
  });
}
