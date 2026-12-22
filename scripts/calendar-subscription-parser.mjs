import { parentPort, workerData } from 'node:worker_threads';
import { expandResource } from './icloud-events.mjs';

const { sources, from, to } = workerData;
parentPort.postMessage(sources.map(({ id, ics }) => {
  try {
    const expanded = expandResource({ ics }, from, to);
    if (expanded.length > 1000) throw Error();
    const events = expanded.map(event => ({
      id: JSON.stringify(['ics', id, event.uid, event.recurrence, event.date]),
      occurrenceId: event.allDay ? JSON.stringify(['ics', id, event.uid, event.recurrence]) : undefined,
      date: event.date, time: event.time, end: event.end, allDay: event.allDay,
      startDate: event.startDate, startTime: event.startTime,
      endDate: event.endDate, endTime: event.endTime,
      title: String(event.title).slice(0, 300),
      location: String(event.location).slice(0, 500),
      description: String(event.description).slice(0, 3000)
    }));
    if (Buffer.byteLength(JSON.stringify(events)) > 480000) throw Error();
    return { id, events };
  } catch {
    return { id, error: 'Die ICS-Datei enthält ungültige oder zu viele Termine.' };
  }
}));
