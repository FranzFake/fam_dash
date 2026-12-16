export const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const dateObj = value => new Date(value + 'T12:00:00Z');
export const shift = (value, count) => { const d = dateObj(value); d.setUTCDate(d.getUTCDate() + count); return d.toISOString().slice(0, 10); };
export const week = value => Array.from({ length: 7 }, (_, i) => shift(value, i + 1 - (dateObj(value).getUTCDay() || 7)));
export const label = (value, options) => new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', ...options }).format(dateObj(value));
export const timeNow = () => new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' }).format(new Date());
export const mins = value => { const [h, m] = value.split(':').map(Number); return h * 60 + m; };
export const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(dateObj(value).getTime()) && dateObj(value).toISOString().slice(0, 10) === value;
export const monthShift = (value, count) => { const d = dateObj(value); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + count); return d.toISOString().slice(0, 10); };
