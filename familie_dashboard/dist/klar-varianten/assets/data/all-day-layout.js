import { shift } from '../dates.js';

export const isMultiDay = event => event.allDay && event.startDate &&
  event.endDate && event.endDate > shift(event.startDate, 1);

export function allDayLayout(days, joinDates = true) {
  const segments = [], latest = new Map();
  days.forEach((items, column) => {
    for (const event of items) {
      const key = joinDates && event.occurrenceId ? JSON.stringify([event.calendar, event.occurrenceId]) : null;
      const previous = key && latest.get(key);
      if (previous?.last === column - 1) {
        previous.last = column;
        previous.lastDate = event.date;
      } else {
        const segment = { event, first: column, last: column, lastDate: event.date };
        segments.push(segment);
        if (key) latest.set(key, segment);
      }
    }
  });
  segments.sort((a, b) => a.first - b.first || b.last - a.last);
  const laneEnds = [];
  for (const segment of segments) {
    const { event, first, last, lastDate } = segment;
    let lane = laneEnds.findIndex(end => end < first);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = last;
    segment.lane = lane;
    segment.continuesBefore = Boolean(joinDates && event.startDate && event.startDate < event.date);
    segment.continuesAfter = Boolean(joinDates && event.endDate && event.endDate > shift(lastDate, 1));
  }
  return { segments, rows: laneEnds.length };
}
