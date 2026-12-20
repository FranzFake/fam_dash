import { transitPreferences } from './data/transit.js';
import { field } from './ui.js';
import { icon } from './icons.js';
export function transitSettingsSection(settings) {
  const s = transitPreferences(settings);
  return `<section class="settings-panel settings-transit" id="transit-settings"><div class="settings-panel-title">${icon('transit')}<h2>Unterwegs · BVG & Google Maps</h2></div>
    ${field('transitOrigin', 'Startadresse · Zuhause', s.origin, 'text', 'maxlength="200" autocomplete="street-address" placeholder="Straße, Hausnummer, PLZ und Ort"')}
    <div class="field-row" style="margin-top:20px">
      ${field('transitBoardingBuffer', 'Loslaufpuffer · Minuten', s.boardingBuffer, 'number', 'min="0" max="15" step="1" required inputmode="numeric"')}
      ${field('transitLeadDefault', 'Ankunft vor Terminbeginn · Minuten', s.arrivalLead.default, 'number', 'min="0" max="90" step="1" required inputmode="numeric"')}
    </div>
    <p class="hint">Beispiel: Termin um 16:00 Uhr, 10 Minuten vorher ankommen → Ankunftsziel 15:50 Uhr. Gilt für BVG und Google Maps in allen Kalendern. Der Loslaufpuffer kommt zusätzlich vor den Weg; Fußwege sind Teil der Verbindung.</p>
    <details><summary>Abweichende Ankunftszeiten für Kinder</summary><div class="field-row" style="margin-top:16px">
      ${field('transitLeadOskar', 'Oskar · Minuten vor Terminbeginn', s.arrivalLead.oskar ?? '', 'number', 'min="0" max="90" step="1" inputmode="numeric" placeholder="Standard übernehmen"')}
      ${field('transitLeadKarl', 'Karl · Minuten vor Terminbeginn', s.arrivalLead.karl ?? '', 'number', 'min="0" max="90" step="1" inputmode="numeric" placeholder="Standard übernehmen"')}
    </div><p class="hint">Leer lassen, um den Standard zu verwenden.</p></details>
    <p class="hint">Diese Einstellungen werden zentral für alle Bildschirme gespeichert. Erst bei einer Suche werden Start und Ziel an den jeweiligen Routendienst übertragen. Änderungen hier zuerst speichern.</p>
    <a class="text-button" style="display:inline-flex;align-items:center;min-height:48px;margin-top:8px" href="./fahrt.html">Verbindung planen ${icon('right')}</a></section>`;
}
export function readTransitSettings(form) {
  const number = (key, optional = false) => {
    const raw = String(form.get(key) ?? '').trim();
    return raw === '' ? optional ? null : NaN : Number(raw);
  };
  const arrivalLead = {default:number('transitLeadDefault'),oskar:number('transitLeadOskar',true),karl:number('transitLeadKarl',true)}, boardingBuffer = number('transitBoardingBuffer');
  if (!Object.values(arrivalLead).every(n => n === null || Number.isInteger(n) && n >= 0 && n <= 90) || !Number.isInteger(boardingBuffer) || boardingBuffer < 0 || boardingBuffer > 15) throw Error('Bitte gültige Vorlaufzeiten angeben.');
  return { transit: { origin: String(form.get('transitOrigin') || '').trim().slice(0, 200), arrivalLead, boardingBuffer } };
}
