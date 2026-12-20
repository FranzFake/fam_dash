import { transitPreferences } from './data/transit.js';
import { field } from './ui.js';
import { icon } from './icons.js';
export function transitSettingsSection(settings) {
  const s = transitPreferences(settings);
  return `<section class="settings-panel settings-transit" id="transit-settings"><div class="settings-panel-title">${icon('transit')}<h2>Unterwegs · BVG / VBB</h2></div>${field('transitOrigin', 'Startadresse · Zuhause', s.origin, 'text', 'maxlength="200" autocomplete="street-address" placeholder="Straße, Hausnummer, PLZ und Ort"')}<div class="field-row" style="margin-top:20px">${field('transitLeadOskar', 'Oskar · Minuten vor Terminbeginn', s.arrivalLead.oskar, 'number', 'min="0" max="90" step="1" required inputmode="numeric"')}${field('transitLeadKarl', 'Karl · Minuten vor Terminbeginn', s.arrivalLead.karl, 'number', 'min="0" max="90" step="1" required inputmode="numeric"')}</div><div style="margin-top:20px">${field('transitBoardingBuffer', 'Zusätzlicher Puffer an der Haltestelle · Minuten', s.boardingBuffer, 'number', 'min="0" max="15" step="1" required inputmode="numeric"')}</div><p class="hint">Beispiel: Training um 16:00 Uhr und 10 Minuten Vorlauf → gewünschte Ankunft spätestens 15:50 Uhr. Fußwege und Einstiegspuffer werden zusätzlich berücksichtigt. Über „BVG-Verbindung“ im Kalendertermin werden Ziel, Datum und Beginn übernommen.</p><p class="hint">Die Startadresse wird zentral in der App für alle Bildschirme gespeichert. Erst bei einer Suche werden Start und Ziel direkt an den unabhängigen Fahrplandienst transport.rest übertragen. Änderungen hier zuerst speichern.</p><a class="text-button" style="display:inline-flex;align-items:center;min-height:48px;margin-top:8px" href="./fahrt.html">Verbindung planen ${icon('right')}</a></section>`;
}
export function readTransitSettings(form) {
  const arrivalLead = { oskar: Number(form.get('transitLeadOskar')), karl: Number(form.get('transitLeadKarl')) }, boardingBuffer = Number(form.get('transitBoardingBuffer'));
  if (!Object.values(arrivalLead).every(n => Number.isInteger(n) && n >= 0 && n <= 90) || !Number.isInteger(boardingBuffer) || boardingBuffer < 0 || boardingBuffer > 15) throw Error('Bitte gültige Vorlaufzeiten angeben.');
  return { transit: { origin: String(form.get('transitOrigin') || '').trim().slice(0, 200), arrivalLead, boardingBuffer } };
}
