export const DEFAULT_NIGHT_DARKNESS = 50;
export const NIGHT_PALETTE_KEY = 'family-dashboard:appearance-palette:v1';

export function nightDarkness(value) {
  if (value === null || value === undefined || value === '' || !['string', 'number'].includes(typeof value)) return DEFAULT_NIGHT_DARKNESS;
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(Math.min(100, Math.max(0, number))) : DEFAULT_NIGHT_DARKNESS;
}

export function nightAppearance(settings = {}) {
  return { nightDarkness: nightDarkness(settings.nightDarkness), nightSurface: settings.nightSurface === 'gray' ? 'gray' : 'blue', nightGray: nightDarkness(settings.nightGray) };
}

const base = Object.freeze({
  canvas: '#10151e', panel: '#19212e', ink: '#dbe3ef', muted: '#a0adc0', line: '#2a3545', soft: '#25344f',
  'coral-bg': '#422e2a', 'coral-ink': '#efb8a8', 'blue-bg': '#283952', 'blue-ink': '#bacfee',
  'yellow-bg': '#3b3524', 'yellow-ink': '#e2d1a0', 'green-bg': '#283c30', 'green-ink': '#b4d1bb',
  'purple-bg': '#382f48', 'purple-ink': '#d1bce8', 'orange-bg': '#423522', 'orange-ink': '#e7c291',
  'pink-bg': '#432d3a', 'pink-ink': '#e1b5cd', 'weekend-bg': '#252c36', 'rain-fill': '#36527d',
  'primary-bg': '#4c6dc5',
});

export function nightPalette(value, settings = {}) {
  const level = nightDarkness(value), lighter = level < 50;
  const strength = Math.abs(level - 50) / 50;
  const palette = Object.fromEntries(Object.entries(base).map(([key, color]) => {
    const text = key === 'ink' || key === 'muted' || key.endsWith('-ink');
    const amount = lighter ? strength * .16 : text || key === 'primary-bg' ? 0 : strength * .55;
    const target = lighter ? 255 : 0;
    return [key, '#' + [1, 3, 5].map(i => {
      const channel = parseInt(color.slice(i, i + 2), 16);
      return Math.round(channel + (target - channel) * amount).toString(16).padStart(2, '0');
    }).join('')];
  }));
  if (settings.nightSurface === 'gray') {
    const gray = channel => '#' + Math.round(channel).toString(16).padStart(2, '0').repeat(3);
    const light = channel => { const c = channel / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
    const ratio = (a, b) => (Math.max(light(a), light(b)) + .05) / (Math.min(light(a), light(b)) + .05);
    const canvas = Math.round(170 - nightDarkness(settings.nightGray) * 1.54), panel = canvas + 16;
    const ink = ratio(0, panel) >= ratio(255, panel) ? 0 : 255;
    let muted = 112;
    while (ratio(muted, panel) < 4.5 && muted !== ink) muted += Math.sign(ink - muted);
    Object.assign(palette, { canvas: gray(canvas), panel: gray(panel), ink: gray(ink), muted: gray(muted),
      line: gray(panel + (ink < panel ? -22 : 22)), soft: gray(panel + (ink < panel ? -12 : 12)),
      'weekend-bg': gray(panel + (ink < panel ? -12 : 12)) });
    const luminance = rgb => rgb.map(light).reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
    const source = ink < panel ? [21, 53, 117] : [165, 191, 255];
    let accent;
    for (let step = 0; step <= 100; step++) {
      accent = source.map(c => Math.round(c + (ink - c) * step / 100));
      const a = luminance(accent), b = light(panel);
      if ((Math.max(a, b) + .05) / (Math.min(a, b) + .05) >= 4.5) break;
    }
    palette.accent = '#' + accent.map(c => c.toString(16).padStart(2, '0')).join('');
  } else palette.accent = '#8ba9ff';
  return palette;
}
