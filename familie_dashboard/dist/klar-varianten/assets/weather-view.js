import { weatherFeed } from './data/weather.js';
import { label } from './dates.js';
import { esc } from './ui.js';
import { icon } from './icons.js';

const value = (number, suffix = '') => Number.isFinite(number) ? Math.round(number) + suffix : '–';
const clock = (at, zone) => new Intl.DateTimeFormat('de-DE', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(at);
const localDate = w => new Intl.DateTimeFormat('sv-SE', { timeZone: w.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(Date.now());
const stale = state => !!state.data && (!!state.error || Date.now() - state.updatedAt > 30 * 60000 || localDate(state.data) !== state.data.date);
const rainAmount = number => Number.isFinite(number) ? new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(number) : '–';
const rainScale = readings => {
  const peak = Math.max(2, ...readings.filter(Number.isFinite)), magnitude = 10 ** Math.floor(Math.log10(peak));
  return [1, 2, 5, 10].find(step => step * magnitude >= peak) * magnitude;
};

export function weatherCurrent(state = weatherFeed.state) {
  const w = state.data, old = stale(state);
  const status = old ? 'Veraltet · Verbindung prüfen' : state.loading ? 'Wird aktualisiert …' : w ? `Stand ${clock(w.observedAt, w.timezone)}` : state.loading ? 'Wird geladen …' : 'Ort in Einstellungen wählen';
  return `<button class="weather-current ${old ? 'weather-stale' : ''}" data-action="weather" title="${esc(w?.location.label || 'Wettervorhersage öffnen')}" aria-label="Wetter öffnen${old ? ', Daten veraltet' : ''}">${icon(w?.icon || 'cloud')}<strong>${value(w?.temperature, '°')}</strong><span>${esc(w?.condition || 'Wetter')}<small class="weather-location">${esc(w?.location.name || state.query || 'Wetterort fehlt')}</small><small class="weather-freshness">${status}</small></span>${w ? `<span class="high-low">${value(w.high, '°')} <small>/ ${value(w.low, '°')}</small></span>` : ''}</button>`;
}

export function rainForecast(state = weatherFeed.state) {
  const w = state.data;
  if (!w) return '';
  const now = Date.now(), date = localDate(w), day = w.daily.find(day => day.date === date);
  const hours = w.hourly.filter(hour => hour.at + 3600000 > now && hour.at < now + 12 * 3600000).slice(0, 12);
  const next = hours.find(hour => Number.isFinite(hour.rainAmount) && hour.rainAmount > 0);
  const complete = hours.length === 12 && hours[0].at <= now && hours.every((hour, i) => Number.isFinite(hour.rainAmount) && (!i || hour.at - hours[i - 1].at === 3600000));
  const hint = next ? next.at <= now ? 'Heute · Regen jetzt' : `Heute · Regen ${next.date !== date ? 'morgen ' : 'ab '}${next.time}` : complete ? 'Heute · 12 Std. trocken' : 'Heute · Prognose unvollständig';
  const max = rainScale(hours.map(hour => hour.rainAmount));
  const description = `Regenmenge heute: ${rainAmount(day?.rainAmount)} mm. ${hint}. Balken: stündliche Regenmenge der nächsten zwölf Stunden in Millimetern.`;
  return `<button class="rain-widget" data-action="weather-radar" aria-label="${esc(description)} Live-Regenradar und Tagesverlauf öffnen" title="${esc(description)} Live-Regenradar öffnen">${icon('rain')}<span><strong>${rainAmount(day?.rainAmount)} mm</strong><small>${hint}</small></span><div class="rain-bars" aria-hidden="true">${hours.map(h => `<i title="${h.time} Uhr: ${rainAmount(h.rainAmount)} mm" style="height:${Number.isFinite(h.rainAmount) ? h.rainAmount / max * 100 : 0}%" ${Number.isFinite(h.rainAmount) ? '' : 'class="weather-missing"'}></i>`).join('')}</div></button>`;
}

export function weatherChart(detailed = false, state = weatherFeed.state) {
  if (!state.data) {
    const text = state.error || (state.loading ? 'Wetterdaten werden geladen …' : 'Einen Ort unter Einstellungen → Kalender → Wetter speichern.');
    return `<div class="weather-chart weather-placeholder"><span role="status">${esc(text)}</span>${state.query ? '<button class="text-button" data-action="weather-refresh">Erneut laden</button>' : '<a href="./einstellungen.html#weather-settings">Wetterort einstellen</a>'}</div>`;
  }
  const days = state.data.daily, height = detailed ? 184 : 64;
  const top = 14, bottom = height - (detailed ? 30 : 18), step = 100 / days.length;
  const temperatures = days.flatMap(d => [d.low, d.high]).filter(Number.isFinite);
  const min = temperatures.length ? Math.floor((Math.min(...temperatures) - 1) / 5) * 5 : 0;
  const max = temperatures.length ? Math.ceil((Math.max(...temperatures) + 1) / 5) * 5 : 5;
  const rainMax = rainScale(days.map(day => day.rainAmount));
  const x = i => step * (i + .5), y = t => bottom - (t - min) / (max - min) * (bottom - top);
  const line = key => {
    const segments = [[]];
    days.forEach((day, i) => { if (Number.isFinite(day[key])) segments.at(-1).push(`${x(i) * 10},${y(day[key])}`); else segments.push([]); });
    return segments.filter(points => points.length).map(points => `<polyline class="weather-chart-${key}" points="${points.join(' ')}"/>`).join('');
  };
  const titleId = `weather-chart-title-${detailed ? 'detail' : 'header'}`, descId = titleId + '-description';
  const description = days.map(d => `${label(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}: ${value(d.high)} bis ${value(d.low)} Grad, ${rainAmount(d.rainAmount)} mm Regenmenge.`).join(' ');
  // Keep fonts, dots and bar corners at their natural size; only line coordinates stretch.
  const svg = `<svg class="weather-chart-svg" width="100%" height="${height}" role="img" aria-labelledby="${titleId} ${descId}"><title id="${titleId}">Wetter für die kommenden ${days.length} Tage</title><desc id="${descId}">Linien: Tageshöchst- und Tiefsttemperatur in Grad Celsius. Balken: tägliche Regenmenge in Millimetern. Fehlende Werte sind als Strich dargestellt. ${esc(description)}</desc>
    ${temperatures.length ? `<text class="weather-chart-axis" x="5%" dx="-6" y="${top + 3}" text-anchor="end">${max}°</text><text class="weather-chart-axis" x="5%" dx="-6" y="${bottom + 3}" text-anchor="end">${min}°</text>` : ''}<text class="weather-chart-axis" x="92%" dx="6" y="${top + 3}">${rainAmount(rainMax)} mm</text><text class="weather-chart-axis" x="92%" dx="6" y="${bottom + 3}">0 mm</text>
    <svg class="weather-chart-plot" x="5%" width="87%" height="${height}">
    ${[top, (top + bottom) / 2, bottom].map(n => `<line class="weather-chart-grid" x1="0" x2="100%" y1="${n}" y2="${n}"/>`).join('')}
    ${days.map((d, i) => { const bar = Number.isFinite(d.rainAmount) ? (bottom - top) * d.rainAmount / rainMax : null; return `<g class="weather-chart-day" data-forecast-date="${d.date}"><title>${esc(label(d.date, { weekday: 'long', day: 'numeric', month: 'long' }))}: ${value(d.high, '°')} / ${value(d.low, '°')} · ${rainAmount(d.rainAmount)} mm Regenmenge</title>${bar !== null ? `<rect class="weather-chart-bar" x="${x(i) - step * .14}%" y="${bottom - bar}" width="${step * .28}%" height="${bar}" rx="3"/>` : ''}<text class="weather-chart-date" x="${x(i)}%" y="${height - 2}" text-anchor="middle">${d.date === localDate(state.data) ? 'Heute' : label(d.date, { weekday: 'short', day: 'numeric' }).replaceAll('.', '')}</text></g>`; }).join('')}
    <svg width="100%" height="${height}" viewBox="0 0 1000 ${height}" preserveAspectRatio="none" overflow="visible" aria-hidden="true">${line('low')}${line('high')}</svg>
    ${days.map((d, i) => `${Number.isFinite(d.high) ? `<circle class="weather-chart-point" cx="${x(i)}%" cy="${y(d.high)}" r="2.6"/>` : ''}<text class="weather-chart-value" x="${x(i)}%" y="${Number.isFinite(d.high) ? y(d.high) - 6 : top + 6}" text-anchor="middle">${value(d.high, '°')}</text>${detailed && Number.isFinite(d.low) ? `<text class="weather-chart-low-value" x="${x(i)}%" y="${y(d.low) + 14}" text-anchor="middle">${value(d.low, '°')}</text>` : ''}`).join('')}
    </svg>
  </svg>`;
  const caption = `<span class="weather-chart-caption"><strong>${days.length} Tage${stale(state) ? ' · veraltet' : ''}</strong><span class="weather-chart-legend"><span><i class="legend-temperature"></i>Höchst</span><span><i class="legend-temperature-low"></i>Tiefst</span><span><i class="legend-rain"></i>Regenmenge mm</span></span></span>`;
  return `<div class="weather-chart ${detailed ? 'weather-chart-detail' : ''}">${caption}<div class="weather-chart-scroll"${detailed ? ' tabindex="0" role="region" aria-label="Vorhersagediagramm, seitlich scrollbar"' : ''}>${detailed ? svg : `<button class="weather-chart-open" data-action="weather-forecast" aria-label="${days.length}-Tage-Vorhersage öffnen">${svg}</button>`}</div></div>`;
}

export const weatherHeader = () => weatherCurrent() + rainForecast() + weatherChart();

export function weatherDayChart(state = weatherFeed.state) {
  const w = state.data;
  if (!w) return weatherChart(false, state);
  const date = localDate(w), hours = w.hourly.filter(hour => hour.date === date);
  if (!hours.length) return '<div class="weather-chart weather-chart-detail weather-placeholder" role="status">Für heute sind noch keine stündlichen Wetterdaten verfügbar.</div>';
  const height = 248, top = 26, bottom = 184;
  const temperatures = hours.map(hour => hour.temperature).filter(Number.isFinite);
  const min = temperatures.length ? Math.floor((Math.min(...temperatures) - 1) / 5) * 5 : 0;
  const max = temperatures.length ? Math.ceil((Math.max(...temperatures) + 1) / 5) * 5 : 5;
  const rainMax = rainScale(hours.map(hour => hour.rainAmount));
  const first = hours[0].at, count = (hours.at(-1).at - first) / 3600000 + 1, step = 100 / count;
  const x = hour => ((hour.at - first) / 3600000 + .5) * step;
  const y = temperature => bottom - (temperature - min) / (max - min) * (bottom - top);
  const segments = [[]];
  hours.forEach((hour, i) => {
    if (i && hour.at - hours[i - 1].at > 3600000) segments.push([]);
    if (Number.isFinite(hour.temperature)) segments.at(-1).push(`${x(hour) * 10},${y(hour.temperature)}`);
    else segments.push([]);
  });
  const line = segments.filter(points => points.length).map(points => `<polyline class="weather-chart-high" points="${points.join(' ')}"/>`).join('');
  const hourTitle = hour => `${hour.time} Uhr: ${value(hour.temperature, '°C')}, ${rainAmount(hour.rainAmount)} mm Niederschlag`;
  const svg = `<svg class="weather-chart-svg" width="100%" height="${height}" role="img" aria-labelledby="weather-day-title weather-day-description"><title id="weather-day-title">Stündlicher Wetterverlauf für heute, ${esc(label(date, { day: 'numeric', month: 'long' }))}</title><desc id="weather-day-description">Temperatur in Grad Celsius als Linie. Stündliche Regenmenge in Millimetern als Balken. Fehlende Werte sind als Strich dargestellt. ${esc(hours.map(hourTitle).join('. '))}</desc>
    ${temperatures.length ? `<text class="weather-chart-axis" x="8%" dx="-8" y="${top + 3}" text-anchor="end">${max}°C</text><text class="weather-chart-axis" x="8%" dx="-8" y="${bottom + 3}" text-anchor="end">${min}°C</text>` : ''}<text class="weather-chart-axis" x="92%" dx="8" y="${top + 3}">${rainAmount(rainMax)} mm</text><text class="weather-chart-axis" x="92%" dx="8" y="${bottom + 3}">0 mm</text>
    <svg class="weather-chart-plot" x="8%" width="84%" height="${height}">
    ${[top, (top + bottom) / 2, bottom].map(n => `<line class="weather-chart-grid" x1="0" x2="100%" y1="${n}" y2="${n}"/>`).join('')}
    ${hours.map((hour, i) => {
      const bar = Number.isFinite(hour.rainAmount) ? (bottom - top) * hour.rainAmount / rainMax : null;
      return `<g class="weather-chart-hour" data-forecast-hour="${hour.at}"><title>${esc(hourTitle(hour))}</title>${hour.at <= Date.now() && hour.at + 3600000 > Date.now() ? `<rect class="weather-chart-current-hour" x="${x(hour) - step / 2}%" width="${step}%" y="${top}" height="${bottom - top}"/>` : ''}${bar !== null ? `<rect class="weather-chart-bar" x="${x(hour) - step * .3}%" y="${bottom - bar}" width="${step * .6}%" height="${bar}" rx="2"/>` : ''}${i % 2 === 0 || i === hours.length - 1 ? `<text class="weather-chart-date" x="${x(hour)}%" y="210" text-anchor="middle">${esc(hour.time)}</text>` : ''}<text class="weather-chart-rain-value" x="${x(hour)}%" y="234" text-anchor="middle">${rainAmount(hour.rainAmount)}</text></g>`;
    }).join('')}
    <svg width="100%" height="${height}" viewBox="0 0 1000 ${height}" preserveAspectRatio="none" overflow="visible" aria-hidden="true">${line}</svg>
    ${hours.map((hour, i) => Number.isFinite(hour.temperature) ? `<circle class="weather-chart-point" cx="${x(hour)}%" cy="${y(hour.temperature)}" r="2.5"/>${i % 3 === 0 || i === hours.length - 1 ? `<text class="weather-chart-value" x="${x(hour)}%" y="${y(hour.temperature) - 8}" text-anchor="middle">${value(hour.temperature, '°')}</text>` : ''}` : '').join('')}
    </svg></svg>`;
  return `<div class="weather-chart weather-chart-detail weather-day-chart"><span class="weather-chart-caption"><strong>Heute · ${esc(label(date, { day: 'numeric', month: 'long' }))}${stale(state) ? ' · veraltet' : ''}</strong><span class="weather-chart-legend"><span><i class="legend-temperature"></i>Temperatur °C</span><span><i class="legend-rain"></i>Regenmenge mm</span></span></span><div class="weather-chart-scroll" tabindex="0" role="region" aria-label="Stündlicher Tagesverlauf, seitlich scrollbar">${svg}</div><p class="weather-hourly-hint">Stundenwerte für heute · Regenmenge in mm (1 mm = 1 l/m²). Fehlende Werte: –.</p></div>`;
}

export function weatherDetails(state = weatherFeed.state, { forecast = false } = {}) {
  const w = state.data;
  return `<div class="weather-dialog">${forecast ? '' : weatherCurrent(state)}${state.error ? `<p class="weather-error" role="status">${esc(state.error)}${w ? ' Angezeigt wird der letzte verfügbare Stand.' : ''}</p>` : ''}${forecast ? weatherChart(true, state) : weatherDayChart(state)}${w && !forecast ? `<div class="weather-details"><span>Gefühlt<strong>${value(w.feelsLike, '°')}</strong></span><span>Höchstwert<strong>${value(w.high, '°')}</strong></span><span>Tiefstwert<strong>${value(w.low, '°')}</strong></span><span>Sonnenuntergang<strong>${esc(w.sunset || '–')}</strong></span></div>` : ''}${w ? `<p class="hint">${esc(w.location.label)} · Zeitzone ${esc(w.timezone)} · Wetterstand ${esc(new Intl.DateTimeFormat('de-DE', { timeZone: w.timezone, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(w.observedAt))}</p>` : ''}<div class="weather-actions"><a href="./einstellungen.html#weather-settings">Wetterort ändern</a><button class="text-button" data-action="weather-refresh" ${state.loading || !state.query ? 'disabled' : ''}>${icon('refresh')} ${state.loading ? 'Lädt …' : 'Aktualisieren'}</button></div><p class="weather-source">Wetterdaten: <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a> · Ortsdaten: <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">GeoNames</a> · Aktualisierung alle 15 Minuten</p></div>`;
}
