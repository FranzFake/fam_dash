// Application display preferences, independent of iCloud metadata and subject colors.
export const defaultCalendarColors = Object.freeze({ family: '#237d60', oskar: '#3767cc', karl: '#9250a4' });
export const defaultSubscriptionColor = '#315fe9';
export const normalizeCalendarColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : '';

export function calendarColors(value) {
  return Object.fromEntries(Object.entries(defaultCalendarColors).map(([id, fallback]) => [id,
    normalizeCalendarColor(value?.[id]) || fallback
  ]));
}

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const hex = channels => '#' + channels.map(n => Math.round(n).toString(16).padStart(2, '0')).join('');
const mix = (from, to, amount) => from.map((n, i) => n + (to[i] - n) * amount);
function luminance(channels) {
  const linear = channels.map(n => { const c = n / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
  return linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
}
function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}

export function calendarPalette(color, mode = 'day', surface) {
  const base = rgb(color), night = mode === 'night';
  const background = rgb(hex(mix(rgb(night && /^#[0-9a-f]{6}$/i.test(surface || '') ? surface : night ? '#19212e' : '#ffffff'), base, night ? .22 : .11)));
  const target = night && contrast([255, 255, 255], background) >= contrast([0, 0, 0], background) ? [255, 255, 255] : [0, 0, 0];
  let ink = base;
  // Keep the selected hue while ensuring readable text, even for white/yellow.
  for (let step = 1; contrast(ink, background) < 4.5 && step <= 100; step++) ink = rgb(hex(mix(base, target, step / 100)));
  return { color, ink: hex(ink), bg: hex(background) };
}

export function applyCalendarColors(root, settings, theme, surface) {
  for (const [id, color] of Object.entries(calendarColors(settings?.calendarColors))) {
    for (const [part, value] of Object.entries(calendarPalette(color, theme, surface))) root.style.setProperty(`--calendar-${id}-${part}`, value);
  }
}
