import { berlinInstant, findLocations, findJourneyPage, assessJourney } from './transit-api.js';
import { arrivalLeadFor } from './transit.js';

export function eventRouteDeadline(event, preferences) {
  const lead = arrivalLeadFor(preferences,event.calendar);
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
  const page = await findJourneyPage(origin,destination,deadline,Math.max(3,preferences.boardingBuffer),signal,5);
  const found = page.journeys;
  if (signal?.aborted) throw new DOMException('Abgebrochen','AbortError');
  const updatedAt = Date.now();
  const journeys = found.filter(j => assessJourney(j,deadline,preferences.boardingBuffer,updatedAt).usable);
  if (!journeys.length) throw Error(found.length ? 'Keine der gefundenen Fahrten erreicht den Termin rechtzeitig. Bitte Zeit oder Anschrift prüfen.' : 'Für diese Ankunft wurde keine Verbindung gefunden.');
  return {...page,journey:journeys[0], journeys, origin, destination, deadline, lead, buffer:preferences.boardingBuffer, updatedAt};
}

export async function findEventRoutePage(previous, direction, signal) {
  if (!['earlier','later'].includes(direction)) throw Error('Ungültige Suchrichtung.');
  const key = direction + 'Ref', token = previous[key];
  if (!token) throw Error('Keine weiteren Verbindungen in dieser Richtung verfügbar.');
  const page = await findJourneyPage(previous.origin,previous.destination,previous.deadline,Math.max(3,previous.buffer),signal,5,{[direction+'Than']:token});
  if (signal?.aborted) throw new DOMException('Abgebrochen','AbortError');
  const updatedAt = Date.now(), seen = new Set();
  const journeys = page.journeys.filter(j => {
    const fingerprint = JSON.stringify(j.legs.map(l => [l.tripId,l.line?.name,l.origin?.id,l.destination?.id,l.departure || l.plannedDeparture,l.arrival || l.plannedArrival]));
    if (seen.has(fingerprint) || !assessJourney(j,previous.deadline,previous.buffer,updatedAt).reachable) return false;
    seen.add(fingerprint); return true;
  });
  // Keep the visible page if the provider returns no reachable journeys.
  // Advancing only this cursor lets another tap search beyond the empty page.
  const nextRef = page[key] === token ? null : page[key];
  if (!journeys.length) return {...previous,[key]:nextRef,pageMessage:'Keine weiteren erreichbaren Verbindungen in diesem Abschnitt.'};
  return {...previous,...page,[key]:nextRef,journey:journeys[0],journeys,updatedAt,pageMessage:''};
}

export function googleMapsRoute(event, mode = 'driving') {
  const routeMode = mode === 'transit' ? 'transit' : 'driving';
  const embed = new URL('https://www.google.com/maps');
  embed.search = new URLSearchParams({output:'embed',saddr:event.origin,daddr:event.destination,dirflg:routeMode === 'transit' ? 'r' : 'd',hl:'de'});
  const external = new URL('https://www.google.com/maps/dir/');
  external.search = new URLSearchParams({api:'1',origin:event.origin,destination:event.destination,travelmode:routeMode});
  return {embed:embed.href, external:external.href};
}
