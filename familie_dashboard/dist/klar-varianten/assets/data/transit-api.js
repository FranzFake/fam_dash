// Keyless third-party BVG/HAFAS adapter. No calendar credentials or private data
// are written to URLs on our own site or to persistent browser storage.
const endpoint = 'https://v6.bvg.transport.rest';
const formatter = new Intl.DateTimeFormat('sv-SE', { timeZone:'Europe/Berlin', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
export function berlinInstant(date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error('Datum und Ankunftszeit prüfen.');
  const target = date + ' ' + time, utc = Date.parse(date + 'T' + time + ':00Z');
  const matches = [60, 120].map(offset => utc - offset * 60000).filter(ms => formatter.format(new Date(ms)) === target);
  if (matches.length !== 1) throw Error('Diese Uhrzeit ist ungültig oder durch die Zeitumstellung mehrdeutig. Bitte die Zeit prüfen.');
  return matches[0];
}
async function request(path, params, signal) {
  const controller = new AbortController(), abort = () => controller.abort();
  const timer = setTimeout(abort, 20000);
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once:true });
  try {
    const response = await fetch(endpoint + path + '?' + new URLSearchParams({ ...params, language:'de', pretty:'false' }), { signal:controller.signal, cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer' });
    if (!response.ok) throw Error(response.status === 429 ? 'Der Fahrplandienst erhält gerade zu viele Anfragen. Bitte kurz warten.' : 'Der Fahrplandienst ist momentan nicht verfügbar. Bitte erneut versuchen.');
    return await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
    if (controller.signal.aborted) throw Error('Der Fahrplandienst antwortet nicht rechtzeitig. Bitte erneut versuchen.');
    if (error instanceof TypeError) throw Error('Fahrplandienst nicht erreichbar. Internetverbindung oder Datenanbieter prüfen.');
    throw error;
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}
function locationPoint(value) {
  const loc = value.location || value;
  if (value.type === 'stop' && value.id) return { type:'stop', id:value.id, name:value.name };
  if (!Number.isFinite(loc.latitude) || !Number.isFinite(loc.longitude)) return null;
  return { type:'location', latitude:loc.latitude, longitude:loc.longitude, name:loc.address || value.name || loc.name || value.address || 'Adresse' };
}
export async function findLocations(query, signal, allowStops = true) {
  const values = await request('/locations', { query, results:'5', addresses:'true', poi:'true', stops:String(allowStops), fuzzy:'true' }, signal);
  if (!Array.isArray(values)) throw Error('Die Adresssuche hat keine gültige Antwort geliefert.');
  return values.map(locationPoint).filter(value => value && (allowStops || value.type !== 'stop'));
}
function locationParams(prefix, value) {
  if (value.type === 'stop') return { [prefix]:value.id };
  return { [prefix+'.latitude']:value.latitude, [prefix+'.longitude']:value.longitude, [prefix+'.address']:value.name };
}
function isCancelledJourney(journey) {
  // Reject the entire route when any used leg is cancelled, including transfers.
  // General disruption remarks can concern other trips and are not cancellation flags.
  return journey.cancelled === true || journey.legs.some(leg => leg.cancelled === true);
}
export async function findJourneyPage(from, to, arrival, transferTime, signal, count = 3, cursor = {}) {
  const results = String(Math.min(5,Math.max(1,Math.round(Number(count) || 3))));
  const ref = value => typeof value === 'string' && value.length > 0 && value.length <= 16000 ? value : null;
  const earlierThan = ref(cursor.earlierThan), laterThan = ref(cursor.laterThan);
  if (earlierThan && laterThan) throw Error('Bitte nur eine Suchrichtung wählen.');
  const timing = earlierThan ? {earlierThan} : laterThan ? {laterThan} : {arrival:new Date(arrival).toISOString()};
  const result = await request('/journeys', { ...locationParams('from', from), ...locationParams('to', to), ...timing, results, stopovers:'false', transferTime:String(transferTime), polylines:'false', tickets:'false' }, signal);
  if (!Array.isArray(result.journeys)) throw Error('Der Fahrplandienst hat keine gültigen Verbindungen geliefert.');
  const candidates = result.journeys.filter(j => j && Array.isArray(j.legs) && j.legs.length);
  const journeys = candidates.filter(j => !isCancelledJourney(j));
  if (candidates.length && !journeys.length) throw Error('Alle gefundenen Verbindungen enthalten eine ausgefallene Fahrt. Bitte erneut suchen.');
  return {journeys,earlierRef:ref(result.earlierRef),laterRef:ref(result.laterRef)};
}
export async function findJourneys(from, to, arrival, transferTime, signal, count = 3) {
  return (await findJourneyPage(from,to,arrival,transferTime,signal,count)).journeys;
}
export function assessJourney(journey, deadline, buffer, now = Date.now()) {
  const legs = journey.legs, first = legs[0], last = legs.at(-1);
  const plannedStart = Date.parse(first.plannedDeparture || first.departure), actualStart = Date.parse(first.departure || first.plannedDeparture);
  const arrival = Date.parse(last.arrival || last.plannedArrival), plannedArrival = Date.parse(last.plannedArrival || last.arrival);
  const leave = Math.min(plannedStart, actualStart) - buffer * 60000;
  const cancelled = isCancelledJourney(journey), late = Math.max(arrival, plannedArrival) > deadline;
  const missedTransfer = legs.some((l, i) => i > 0 && Date.parse(legs[i-1].arrival || legs[i-1].plannedArrival) > Date.parse(l.departure || l.plannedDeparture));
  const valid = [plannedStart, actualStart, arrival, plannedArrival, leave].every(Number.isFinite);
  const reason = cancelled ? 'Fahrt fällt aus' : !valid ? 'Zeiten unvollständig' : leave < now ? 'Nicht mehr von Zuhause erreichbar' : missedTransfer ? 'Anschluss nicht erreichbar' : late ? 'Ankunft nach gewünschtem Vorlauf' : '';
  return { leave, arrival, reason, late, reachable:!cancelled && valid && leave >= now && !missedTransfer, usable:!reason, vehicles:legs.filter(l => !l.walking), duration:Math.ceil((arrival - leave) / 60000) };
}
