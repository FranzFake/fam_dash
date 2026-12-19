export const DEFAULT_NIGHT_DARKNESS = 50;

export function nightDarkness(value) {
  if (value === null || value === undefined || value === '' || !['string', 'number'].includes(typeof value)) return DEFAULT_NIGHT_DARKNESS;
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(Math.min(100, Math.max(0, number))) : DEFAULT_NIGHT_DARKNESS;
}

const base = Object.freeze({
  canvas: '#10151e', panel: '#19212e', ink: '#dbe3ef', muted: '#a0adc0', line: '#2a3545', soft: '#25344f',
  'coral-bg': '#422e2a', 'coral-ink': '#efb8a8', 'blue-bg': '#283952', 'blue-ink': '#bacfee',
  'yellow-bg': '#3b3524', 'yellow-ink': '#e2d1a0', 'green-bg': '#283c30', 'green-ink': '#b4d1bb',
  'purple-bg': '#382f48', 'purple-ink': '#d1bce8', 'orange-bg': '#423522', 'orange-ink': '#e7c291',
  'pink-bg': '#432d3a', 'pink-ink': '#e1b5cd', 'weekend-bg': '#252c36', 'rain-fill': '#36527d',
  'primary-bg': '#4c6dc5',
});

export function nightPalette(value) {
  const level = nightDarkness(value), lighter = level < 50;
  const strength = Math.abs(level - 50) / 50;
  return Object.fromEntries(Object.entries(base).map(([key, color]) => {
    const text = key === 'ink' || key === 'muted' || key.endsWith('-ink');
    const amount = lighter ? strength * .16 : text || key === 'primary-bg' ? 0 : strength * .55;
    const target = lighter ? 255 : 0;
    return [key, '#' + [1, 3, 5].map(i => {
      const channel = parseInt(color.slice(i, i + 2), 16);
      return Math.round(channel + (target - channel) * amount).toString(16).padStart(2, '0');
    }).join('')];
  }));
}
