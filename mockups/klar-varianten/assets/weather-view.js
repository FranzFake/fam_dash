import { getWeather } from './data/weather.js';
import { label } from './dates.js';
import { esc } from './ui.js';
import { icon } from './icons.js';

export function rainForecast() {
  const w = getWeather();
  return `<button class="rain-widget" data-action="weather" aria-label="Regenvorhersage für heute öffnen">${icon('rain')}<span><strong>${w.rain}%</strong><small>Regen ab 14 Uhr</small></span><div class="rain-bars" aria-hidden="true">${w.forecast.map(h => `<i style="height:${h.rain}%"></i>`).join('')}</div></button>`;
}

export function weatherChart(detailed = false) {
  const days = getWeather().daily, width = detailed ? 640 : 1000, height = detailed ? 184 : 72;
  const left = 25, right = width - 29, top = 12, bottom = height - 17, step = (right - left) / days.length;
  const min = Math.floor((Math.min(...days.map(d => d.low)) - 1) / 5) * 5;
  const max = Math.ceil((Math.max(...days.map(d => d.high)) + 1) / 5) * 5;
  const x = i => left + step * (i + .5), y = t => bottom - (t - min) / (max - min) * (bottom - top);
  const points = key => days.map((d, i) => `${x(i)},${y(d[key])}`).join(' ');
  const titleId = `weather-chart-title-${detailed ? 'detail' : 'header'}`, descId = titleId + '-description';
  const description = days.map(d => `${label(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}: ${d.high} bis ${d.low} Grad, ${d.rain}% Regenwahrscheinlichkeit.`).join(' ');
  const svg = `<svg class="weather-chart-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-labelledby="${titleId} ${descId}"><title id="${titleId}">Wetter für die kommenden zehn Tage</title><desc id="${descId}">Linien: Tageshöchst- und Tiefsttemperatur in Grad Celsius. Balken: Regenwahrscheinlichkeit in Prozent. Beispieldaten. ${esc(description)}</desc>
    ${[top, (top + bottom) / 2, bottom].map(n => `<line class="weather-chart-grid" x1="${left}" x2="${right}" y1="${n}" y2="${n}"/>`).join('')}
    <text class="weather-chart-axis" x="${left - 5}" y="${top + 3}" text-anchor="end">${max}°</text><text class="weather-chart-axis" x="${left - 5}" y="${bottom + 3}" text-anchor="end">${min}°</text><text class="weather-chart-axis" x="${right + 5}" y="${top + 3}">100%</text><text class="weather-chart-axis" x="${right + 5}" y="${bottom + 3}">0%</text>
    ${days.map((d, i) => { const bar = (bottom - top) * d.rain / 100; return `<g class="weather-chart-day" data-forecast-date="${d.date}"><title>${esc(label(d.date, { weekday: 'long', day: 'numeric', month: 'long' }))}: ${d.high}° / ${d.low}° · ${d.rain}% Regen</title><rect class="weather-chart-bar" x="${x(i) - step * .14}" y="${bottom - bar}" width="${step * .28}" height="${bar}" rx="3"/><text class="weather-chart-date" x="${x(i)}" y="${height - 2}" text-anchor="middle">${i === 0 ? 'Heute' : label(d.date, { weekday: 'short', day: 'numeric' }).replaceAll('.', '')}</text></g>`; }).join('')}
    <polyline class="weather-chart-low" points="${points('low')}"/><polyline class="weather-chart-high" points="${points('high')}"/>
    ${days.map((d, i) => `<circle class="weather-chart-point" cx="${x(i)}" cy="${y(d.high)}" r="2.6"/><text class="weather-chart-value" x="${x(i)}" y="${y(d.high) - 6}" text-anchor="middle">${d.high}°</text>${detailed ? `<text class="weather-chart-low-value" x="${x(i)}" y="${y(d.low) + 14}" text-anchor="middle">${d.low}°</text>` : ''}`).join('')}
  </svg>`;
  const caption = `<span class="weather-chart-caption"><strong>10 Tage</strong><span class="weather-chart-legend"><span><i class="legend-temperature"></i>Höchst</span><span><i class="legend-temperature-low"></i>Tiefst</span><span><i class="legend-rain"></i>Regen %</span></span></span>`;
  return `<div class="weather-chart ${detailed ? 'weather-chart-detail' : ''}">${caption}<div class="weather-chart-scroll">${detailed ? svg : `<button class="weather-chart-open" data-action="weather" aria-label="10-Tage-Wetterdiagramm öffnen">${svg}</button>`}</div></div>`;
}
