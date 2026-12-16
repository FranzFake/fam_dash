import { berlinInstant, findLocations, findJourneys, assessJourney } from './transit-api.js';

export function eventRouteDeadline(event, preferences) {
  const lead = preferences.arrivalLead[event.calendar] ?? 0;
  const deadline = berlinInstant(event.date, event.time) - lead * 60000;
  if (deadline <= Date.now()) throw Error('Der Termin liegt in der Vergangenheit. Bitte Datum oder Uhrzeit für die Fahrt ändern.');
  return {deadline, lead};
}

export async function findEventRoute(event, preferences, signal) {
  const {deadline, lead} = eventRouteDeadline(event, preferences);
  if (!event.origin.trim() || !event.destination.trim()) throw Error('Bitte Start- und Zieladresse ergänzen.');
  const [origins, destinations] = await Promise.all([
    findLocations(event.origin,signal,false), findLocations(event.destination,signal)
  ]);
  if (signal?.aborted) throw new DOMException('Abgebrochen','AbortError');
  const origin = origins[0], destination = destinations[0];
  if (!origin || !destination) throw Error('Start oder Ziel wurde nicht gefunden. Bitte die vollständige Anschrift prüfen.');
  const found = await findJourneys(origin,destination,deadline,Math.max(3,preferences.boardingBuffer),signal,5);
  if (signal?.aborted) throw new DOMException('Abgebrochen','AbortError');
  const updatedAt = Date.now();
  const journeys = found.filter(j => assessJourney(j,deadline,preferences.boardingBuffer,updatedAt).usable);
  if (!journeys.length) throw Error(found.length ? 'Keine der gefundenen Fahrten erreicht den Termin rechtzeitig. Bitte Zeit oder Anschrift prüfen.' : 'Für diese Ankunft wurde keine Verbindung gefunden.');
  return {journey:journeys[0], journeys, origin, destination, deadline, lead, buffer:preferences.boardingBuffer, updatedAt};
}

export function googleMapsRoute(event, mode = 'driving') {
  const routeMode = mode === 'transit' ? 'transit' : 'driving';
  const embed = new URL('https://www.google.com/maps');
  embed.search = new URLSearchParams({output:'embed',saddr:event.origin,daddr:event.destination,dirflg:routeMode === 'transit' ? 'r' : 'd',hl:'de'});
  const external = new URL('https://www.google.com/maps/dir/');
  external.search = new URLSearchParams({api:'1',origin:event.origin,destination:event.destination,travelmode:routeMode});
  return {embed:embed.href, external:external.href};
}
