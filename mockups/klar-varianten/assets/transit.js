import { store } from './data/store.js';
import { transitDemo } from './data/transit.js';
import { pageLayout } from './page-layout.js';
import { initShell } from './shell.js';
import { initAppearance } from './appearance.js';
import { $, esc, initDialogs } from './ui.js';
import { icon } from './icons.js';

let child = 'oskar', scenario = 'normal';
const time = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const line = t => `<b class="transit-line">${t.line}</b>`;
function status(t) {
  if (t.status === 'cancelled') return { label: 'Fahrt fällt aus', heading: 'Diese Bahn fährt nicht.', text: 'Bitte die Verbindung mit einem Erwachsenen prüfen. Eine Alternative muss rechtzeitig erreichbar sein.' };
  if (t.status === 'unknown') return { label: 'Daten nicht aktuell', heading: 'Fahrt noch nicht bestätigt.', text: 'Nur Planzeiten verfügbar. Vor dem Losgehen die aktuelle Fahrtauskunft prüfen.' };
  if (t.status === 'late') return { label: 'Ankunft zu spät', heading: 'Der Vorlauf reicht nicht mehr.', text: `Erwartete Ankunft ${time(t.expectedArrival)} Uhr. Für ${t.arrivalLead} Minuten Vorlauf müsstest du spätestens ${time(t.arriveBy)} Uhr da sein.` };
  if (t.status === 'soon') return { label: 'Jetzt fertig machen', heading: 'In 1 Minute losgehen.', text: 'Sportsachen und Fahrkarte mitnehmen. Dein Weg zur Haltestelle ist schon eingerechnet.' };
  return { label: 'Verbindung passt', heading: 'Alles für deinen Weg im Blick.', text: `Du kommst planmäßig ${t.event.start - t.arrive} Minuten vor Beginn an. Dein eingestellter Vorlauf: ${t.arrivalLead} Minuten.` };
}
function compactCard(t) {
  const blocked = ['cancelled', 'unknown', 'late'].includes(t.status);
  return `<section class="departure-card ${t.status}" aria-label="Dashboard-Kachel · Vorschau"><div class="departure-label">${icon('transit')}<span>Zum Sport</span><b class="transit-person ${child}">${t.event.name}</b></div><div class="departure-count"><span>${blocked ? 'Verbindung prüfen' : 'Zuhause losgehen'}</span><strong>${blocked ? icon('info') : time(t.leave)}</strong><small>${blocked ? esc(status(t).label) : `Noch ${t.leave - t.now} Minuten · inkl. Fußweg & Puffer`}</small></div><div class="departure-service">${line(t)}<div><strong>Richtung ${t.direction}</strong><span>${t.from} · ${time(t.departure)}${t.delay ? ` <em>+${t.delay} Min.</em>` : ''}</span></div></div><div class="departure-destination"><span>${esc(t.event.title)}</span><b>${time(t.event.start)}</b></div><a class="departure-open" href="#journey">Mein Weg ${icon('right')}</a></section>`;
}
function leg(t, type, title, subtitle, start, finish, extra = '') {
  return `<li class="journey-leg leg-${type}"><div class="leg-time"><strong>${time(start)}</strong><small>${time(finish)}</small></div><span class="leg-marker">${icon(type === 'train' ? 'transit' : type === 'buffer' ? 'clock' : 'walk')}</span><div class="leg-content"><div class="leg-title">${type === 'train' ? line(t) : ''}<h3>${title}</h3><b>${finish - start} Min.</b></div><p>${subtitle}</p>${extra}</div></li>`;
}
function journey(t) {
  const info = status(t), cancelled = t.status === 'cancelled', stale = t.status === 'unknown';
  return `<section class="journey-panel" id="journey" tabindex="-1"><header><div><span class="transit-eyebrow">DEIN WEG · BEISPIEL</span><h2>Zuhause <span>→</span> ${esc(t.event.location)}</h2><p>Illustrative Strecke · noch nicht aus eurer Adresse berechnet</p></div><span class="journey-duration">${t.arrive - t.leave}<small>Minuten ab Tür</small></span></header><div class="journey-status ${t.status}" role="status">${icon(cancelled || stale || t.status === 'late' ? 'info' : 'check')}<div><strong>${info.heading}</strong><p>${info.text}</p></div><span>${info.label}</span></div><ol class="journey-legs">${leg(t, 'walk', 'Von Zuhause zur Haltestelle', `${t.walkFrom} Minuten zu Fuß · ${t.from}`, t.leave, t.departure - t.boardingBuffer)}${t.boardingBuffer ? leg(t, 'buffer', 'Zeit zum Einsteigen', 'In Ruhe den richtigen Bahnsteig finden.', t.departure - t.boardingBuffer, t.departure) : ''}${leg(t, 'train', `${t.from} → ${t.to}`, `Richtung ${t.direction} · ohne Umstieg`, t.departure, t.departure + t.ride, `<div class="train-status ${cancelled ? 'cancelled' : ''}">${cancelled ? 'Fällt aus · nicht nehmen' : stale ? 'Planzeit · aktuelle Fahrt nicht bestätigt' : t.delay ? `Beispielverspätung +${t.delay} Min. · Abfahrt voraussichtlich ${time(t.departure + t.delay)}` : 'Planmäßige Abfahrt · Beispiel'}</div>`)}${leg(t, 'walk', 'Von der Bahn zum Sport', `${t.walkTo} Minuten zu Fuß · Ziel aus dem Kalendertermin`, t.departure + t.ride, t.arrive)}</ol><footer class="journey-arrival"><span class="arrival-marker">${icon('check')}</span><div><small>${cancelled ? 'Geplante Ankunft · Fahrt fällt aus' : stale ? 'Unbestätigte Planankunft' : t.delay ? 'Erwartete Ankunft · Beispiel' : 'Geplante Ankunft'}</small><strong>${time(t.expectedArrival)} Uhr</strong></div><div><small>Spätestens ankommen</small><b>${time(t.arriveBy)} Uhr</b><span>${t.arrivalLead} Min. vor ${time(t.event.start)} Uhr</span></div></footer>${t.delay ? '<p class="transit-conservative">Die Losgehzeit bleibt unverändert: Eine Verspätung kann wieder aufgeholt werden. Die Zeiten im Wegverlauf sind die Planzeiten.</p>' : ''}</section>`;
}
function render() {
  const t = transitDemo(child, scenario, store.data.settings);
  const controls = `<div class="transit-top-controls"><div class="transit-people" role="group" aria-label="Kind auswählen">${['oskar','karl'].map(id => `<button data-transit-child="${id}" aria-pressed="${id === child}"><span class="transit-avatar ${id}">${id[0].toUpperCase()}</span>${id === 'oskar' ? 'Oskar' : 'Karl'}</button>`).join('')}</div><div class="transit-calendar-source">${icon('calendar')}<div><strong>${esc(t.event.title)}</strong><span>Ort & Beginn aus dem Kalender · Beispiel</span></div><b>${time(t.event.start)} Uhr</b></div><label class="transit-scenario">Beispielstatus<select id="transit-scenario">${[['normal','Planmäßig'],['soon','Gleich losgehen'],['delay','Verspätung +8 Min.'],['cancelled','Fahrt fällt aus'],['offline','Keine aktuellen Daten']].map(([id, label]) => `<option value="${id}" ${id === scenario ? 'selected' : ''}>${label}</option>`).join('')}</select></label></div>`;
  const content = `<div class="transit-page"><div class="transit-demo-note">${icon('info')}<span>Bedienbarer Entwurf mit Beispieldaten · keine echte Fahrtauskunft. Simulierte Uhrzeit: <b>${time(t.now)} Uhr</b>.</span></div>${controls}<div class="transit-layout"><aside class="transit-preview"><div class="transit-preview-title"><span>SO KÖNNTE DIE KACHEL AUSSEHEN</span><small>Rechts im Dashboard</small></div>${compactCard(t)}<section class="transit-reminder">${icon('shopping')}<div><h3>Vor dem Losgehen</h3><p>Sportsachen, Trinkflasche und Fahrkarte.</p></div></section><a class="transit-settings-link" href="./einstellungen.html#transit-settings">${icon('settings')} Vorlauf & Startadresse einstellen ${icon('right')}</a></aside>${journey(t)}</div><section class="transit-workflow"><div><span>01</span><strong>Termin auswählen</strong><p>Oskar oder Karl · Adresse und Beginn stehen im Kalender.</p></div><div><span>02</span><strong>Rechtzeitig ankommen</strong><p>Vorlauf je Kind in den PIN-Einstellungen pflegen. Aktuell: ${t.event.name} ${t.arrivalLead} Min.</p></div><div><span>03</span><strong>Den Weg kennen</strong><p>Fußwege, Linie, Richtung und Umstiege. Rückweg später aus dem Terminende.</p></div></section></div>`;
  $('#app').innerHTML = pageLayout('transit', 'Unterwegs', 'Zum Sport · rechtzeitig losgehen · den Weg kennen', '<a class="transit-back" href="./">'+icon('left')+' Kalender</a>', content);
  if (['cancelled', 'unknown', 'late'].includes(t.status)) {
    $('.arrival-marker').innerHTML = icon('info');
    $('.arrival-marker').classList.add('uncertain');
  }
  if (t.leave - t.now === 1 && !['cancelled', 'unknown', 'late'].includes(t.status)) {
    $('.departure-count>small').textContent = 'Noch 1 Minute · inkl. Fußweg & Puffer';
  }
  // This preview adds its navigation entry locally; the final dashboard stays intact.
  $('.nav-main').insertAdjacentHTML('beforeend', `<a class="nav-link active" aria-current="page" href="./unterwegs.html">${icon('transit')}<span>Unterwegs</span></a>`);
}
document.addEventListener('click', event => { const button = event.target.closest('[data-transit-child]'); if (button) { child = button.dataset.transitChild; render(); } });
document.addEventListener('change', event => { if (event.target.id === 'transit-scenario') { scenario = event.target.value; render(); } });
window.addEventListener('family-data', render);
initDialogs(); initShell(); render(); initAppearance(() => store.data.settings);
