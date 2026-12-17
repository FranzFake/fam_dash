import { weatherFeed } from './data/weather.js';
import { label } from './dates.js';
import { esc } from './ui.js';
import { icon } from './icons.js';

const value = (number, suffix = '') => Number.isFinite(number) ? Math.round(number) + suffix : '–';
const clock = (at, zone) => new Intl.DateTimeFormat('de-DE', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(at);
const localDate = w => new Intl.DateTimeFormat('sv-SE', { timeZone: w.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(Date.now());
const stale = state => !!state.data && (!!state.error || Date.now() - state.updatedAt > 30 * 60000 || localDate(state.data) !== state.data.date);

export function weatherCurrent(state = weatherFeed.state) {
  const w = state.data, old = stale(state);
  const status = old ? 'Veraltet · Verbindung prüfen' : state.loading ? 'Wird aktualisiert …' : w ? `Stand ${clock(w.observedAt, w.timezone)}` : state.loading ? 'Wird geladen …' : 'Ort in Einstellungen wählen';
  return `<button class="weather-current ${old ? 'weather-stale' : ''}" data-action="weather" title="${esc(w?.location.label || 'Wettervorhersage öffnen')}" aria-label="Wetter öffnen${old ? ', Daten veraltet' : ''}">${icon(w?.icon || 'cloud')}<strong>${value(w?.temperature, '°')}</strong><span>${esc(w?.condition || 'Wetter')}<small class="weather-location">${esc(w?.location.name || state.query || 'Wetterort fehlt')}</small><small class="weather-freshness">${status}</small></span>${w ? `<span class="high-low">${value(w.high, '°')} <small>/ ${value(w.low, '°')}</small></span>` : ''}</button>`;
}

export function rainForecast(state = weatherFeed.state) {
  const w = state.data;
  if (!w) return '';
  const next = w.hourly.find(hour => hour.at + 3600000 > Date.now() && hour.at <= Date.now() + 12 * 3600000 && hour.rain !== null && hour.rain >= 50);
  const hint = next ? next.at <= Date.now() ? 'Regen möglich · jetzt' : `Regen möglich ${next.date !== w.date ? 'morgen ' : 'ab '}${next.time}` : w.forecast.some(hour => hour.rain !== null) ? 'Wenig Regenrisiko voraus' : 'Regenprognose fehlt';
  return `<button class="rain-widget" data-action="weather" aria-label="Regenvorhersage öffnen" title="Höchste Regenwahrscheinlichkeit heute · ${esc(hint)}">${icon('rain')}<span><strong>${value(w.rain, '%')}</strong><small>${hint}</small></span><div class="rain-bars" aria-hidden="true">${w.forecast.map(h => `<i style="height:${h.rain ?? 0}%" ${h.rain === null ? 'class="weather-missing"' : ''}></i>`).join('')}</div></button>`;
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
  const x = i => step * (i + .5), y = t => bottom - (t - min) / (max - min) * (bottom - top);
  const line = key => {
    const segments = [[]];
    days.forEach((day, i) => { if (Number.isFinite(day[key])) segments.at(-1).push(`${x(i) * 10},${y(day[key])}`); else segments.push([]); });
    return segments.filter(points => points.length).map(points => `<polyline class="weather-chart-${key}" points="${points.join(' ')}"/>`).join('');
  };
  const titleId = `weather-chart-title-${detailed ? 'detail' : 'header'}`, descId = titleId + '-description';
  const description = days.map(d => `${label(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}: ${value(d.high)} bis ${value(d.low)} Grad, ${value(d.rain, '%')} Regenwahrscheinlichkeit.`).join(' ');
  // Keep fonts, dots and bar corners at their natural size; only line coordinates stretch.
  const svg = `<svg class="weather-chart-svg" width="100%" height="${height}" role="img" aria-labelledby="${titleId} ${descId}"><title id="${titleId}">Wetter für die kommenden ${days.length} Tage</title><desc id="${descId}">Linien: Tageshöchst- und Tiefsttemperatur in Grad Celsius. Balken: Regenwahrscheinlichkeit in Prozent. Fehlende Werte sind als Strich dargestellt. ${esc(description)}</desc>
    ${temperatures.length ? `<text class="weather-chart-axis" x="5%" dx="-6" y="${top + 3}" text-anchor="end">${max}°</text><text class="weather-chart-axis" x="5%" dx="-6" y="${bottom + 3}" text-anchor="end">${min}°</text>` : ''}<text class="weather-chart-axis" x="95%" dx="6" y="${top + 3}">100%</text><text class="weather-chart-axis" x="95%" dx="6" y="${bottom + 3}">0%</text>
    <svg class="weather-chart-plot" x="5%" width="90%" height="${height}">
    ${[top, (top + bottom) / 2, bottom].map(n => `<line class="weather-chart-grid" x1="0" x2="100%" y1="${n}" y2="${n}"/>`).join('')}
    ${days.map((d, i) => { const bar = (bottom - top) * (d.rain ?? 0) / 100; return `<g class="weather-chart-day" data-forecast-date="${d.date}"><title>${esc(label(d.date, { weekday: 'long', day: 'numeric', month: 'long' }))}: ${value(d.high, '°')} / ${value(d.low, '°')} · ${value(d.rain, '%')} Regen</title>${d.rain !== null ? `<rect class="weather-chart-bar" x="${x(i) - step * .14}%" y="${bottom - bar}" width="${step * .28}%" height="${bar}" rx="3"/>` : ''}<text class="weather-chart-date" x="${x(i)}%" y="${height - 2}" text-anchor="middle">${d.date === localDate(state.data) ? 'Heute' : label(d.date, { weekday: 'short', day: 'numeric' }).replaceAll('.', '')}</text></g>`; }).join('')}
    <svg width="100%" height="${height}" viewBox="0 0 1000 ${height}" preserveAspectRatio="none" overflow="visible" aria-hidden="true">${line('low')}${line('high')}</svg>
    ${days.map((d, i) => `${Number.isFinite(d.high) ? `<circle class="weather-chart-point" cx="${x(i)}%" cy="${y(d.high)}" r="2.6"/>` : ''}<text class="weather-chart-value" x="${x(i)}%" y="${Number.isFinite(d.high) ? y(d.high) - 6 : top + 6}" text-anchor="middle">${value(d.high, '°')}</text>${detailed && Number.isFinite(d.low) ? `<text class="weather-chart-low-value" x="${x(i)}%" y="${y(d.low) + 14}" text-anchor="middle">${value(d.low, '°')}</text>` : ''}`).join('')}
    </svg>
  </svg>`;
  const caption = `<span class="weather-chart-caption"><strong>${days.length} Tage${stale(state) ? ' · veraltet' : ''}</strong><span class="weather-chart-legend"><span><i class="legend-temperature"></i>Höchst</span><span><i class="legend-temperature-low"></i>Tiefst</span><span><i class="legend-rain"></i>Regen %</span></span></span>`;
  return `<div class="weather-chart ${detailed ? 'weather-chart-detail' : ''}">${caption}<div class="weather-chart-scroll">${detailed ? svg : `<button class="weather-chart-open" data-action="weather" aria-label="Wetterdiagramm öffnen">${svg}</button>`}</div></div>`;
}

export const weatherHeader = () => weatherCurrent() + rainForecast() + weatherChart();

export function weatherDetails(state = weatherFeed.state) {
  const w = state.data;
  return `<div class="weather-dialog">${weatherCurrent(state)}${state.error ? `<p class="weather-error" role="status">${esc(state.error)}${w ? ' Angezeigt wird der letzte verfügbare Stand.' : ''}</p>` : ''}${weatherChart(true, state)}${w ? `<h3 class="weather-outlook-title">Die nächsten zwölf Stunden</h3><div class="forecast">${w.forecast.map(h => `<div><span>${h.date !== w.date ? 'Morgen ' : ''}${h.time}</span>${icon(h.icon)}<strong>${value(h.temperature, '°')}</strong><small>${value(h.rain, '%')}</small></div>`).join('')}</div><div class="weather-details"><span>Gefühlt<strong>${value(w.feelsLike, '°')}</strong></span><span>Höchstwert<strong>${value(w.high, '°')}</strong></span><span>Tiefstwert<strong>${value(w.low, '°')}</strong></span><span>Sonnenuntergang<strong>${esc(w.sunset || '–')}</strong></span></div><p class="hint">${esc(w.location.label)} · Zeitzone ${esc(w.timezone)} · Wetterstand ${esc(new Intl.DateTimeFormat('de-DE', { timeZone: w.timezone, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(w.observedAt))}</p>` : ''}<div class="weather-actions"><a href="./einstellungen.html#weather-settings">Wetterort ändern</a><button class="text-button" data-action="weather-refresh" ${state.loading || !state.query ? 'disabled' : ''}>${icon('refresh')} ${state.loading ? 'Lädt …' : 'Aktualisieren'}</button></div><p class="weather-source">Wetterdaten: <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a> · Ortsdaten: <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">GeoNames</a> · Aktualisierung alle 15 Minuten</p></div>`;
}
