// Shared preferences; no credentials, addresses or live requests in this adapter.
const integer = (value, fallback, max) => Number.isInteger(Number(value)) && value !== '' && value != null && Number(value) >= 0 && Number(value) <= max ? Number(value) : fallback;
export function transitPreferences(settings = {}) {
  const s = settings.transit || {};
  return {
    origin: typeof s.origin === 'string' ? s.origin.slice(0, 200).trim() : '',
    arrivalLead: { oskar: integer(s.arrivalLead?.oskar, 10, 90), karl: integer(s.arrivalLead?.karl, 10, 90) },
    boardingBuffer: integer(s.boardingBuffer, 3, 15)
  };
}
export function departurePlan({ eventStart, arrivalLead, walkFrom, ride, walkTo, boardingBuffer, departure }) {
  const values = [eventStart, arrivalLead, walkFrom, ride, walkTo, boardingBuffer, departure];
  if (!values.every(Number.isFinite) || values.some(v => v < 0)) throw Error('Ungültige Reisezeiten');
  return {
    arriveBy: eventStart - arrivalLead,
    leave: departure - walkFrom - boardingBuffer,
    arrive: departure + ride + walkTo,
    fits: departure + ride + walkTo <= eventStart - arrivalLead
  };
}
// Deliberately illustrative. A live adapter must geocode the calendar's location,
// query arrival-based journeys and retain dates, time zones and each individual leg.
export function transitDemo(child = 'oskar', scenario = 'normal', settings = {}) {
  const s = transitPreferences(settings), name = child === 'karl' ? 'Karl' : 'Oskar';
  const event = { title: child === 'karl' ? 'Schwimmtraining' : 'Fußballtraining', location: 'Sporthalle · Beispielziel', start: 16 * 60, calendar: child, name };
  const arrivalLead = s.arrivalLead[child], walkFrom = 7, ride = 3, walkTo = 6;
  const departure = Math.floor((event.start - arrivalLead - walkTo - ride - 5) / 10) * 10 + 5;
  const plan = departurePlan({ eventStart: event.start, arrivalLead, walkFrom, ride, walkTo, boardingBuffer: s.boardingBuffer, departure });
  const delay = scenario === 'delay' ? 8 : 0;
  return { child, event, ...plan, departure, walkFrom, walkTo, ride, delay, arrivalLead,
    boardingBuffer: s.boardingBuffer,
    now: plan.leave - (scenario === 'soon' ? 1 : 12),
    from: 'S Mahlsdorf', to: 'S Kaulsdorf', line: 'S5', direction: 'Westkreuz',
    scenario, expectedArrival: plan.arrive + delay,
    status: scenario === 'cancelled' ? 'cancelled' : scenario === 'offline' ? 'unknown' : plan.arrive + delay > plan.arriveBy ? 'late' : scenario === 'soon' ? 'soon' : 'normal'
  };
}
