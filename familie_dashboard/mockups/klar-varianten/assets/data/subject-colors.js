import { subjectPresentation } from './subjects.js';
import { calendarPalette } from './calendar-colors.js';

const defaults = Object.freeze({blue:'#4270ae',coral:'#a55444',green:'#3d806a',purple:'#8260a6',orange:'#9c7037',pink:'#a25779',yellow:'#8e793c',neutral:'#52657c'});
const applied = new WeakMap();
export const validSubjectColorKey = key => typeof key === 'string' && key.length <= 100 && !/[\u0000-\u001f]/.test(key) && !!subjectPresentation(key).key && subjectPresentation(key).key.length <= 100 && !['proto','constructor','prototype'].includes(subjectPresentation(key).key);

export function subjectColors(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([key,color]) => validSubjectColorKey(key) && typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)).slice(0,500).map(([key,color]) => [subjectPresentation(key).key,color.toLowerCase()]));
}

export function defaultSubjectColor(name) { return defaults[subjectPresentation(name).color]; }
// Names never become raw CSS identifiers or declarations.
const variable = key => '--subject-s' + Array.from(key, char => char.codePointAt(0).toString(16)).join('-');

export function subjectColorStyle(name) {
  if (!String(name || '').trim()) return '--subject-bg:var(--canvas);--subject-ink:var(--muted);--subject-contrast:var(--canvas);--subject-on-contrast:var(--muted)';
  const {key,color} = subjectPresentation(name), prefix = variable(key);
  const bg = color === 'neutral' ? '--canvas' : `--${color}-bg`, ink = color === 'neutral' ? '--muted' : `--${color}-ink`;
  return `--subject-bg:var(${prefix}-bg,var(${bg}));--subject-ink:var(${prefix}-ink,var(${ink}));--subject-contrast:var(${prefix}-contrast,${defaults[color]});--subject-on-contrast:#ffffff`;
}

export function applySubjectColors(root, settings, theme, surface) {
  for (const property of applied.get(root) || []) root.style.removeProperty(property);
  const properties = [];
  for (const [key,color] of Object.entries(subjectColors(settings?.subjectColors))) {
    const palette = calendarPalette(color,theme,surface), contrast = calendarPalette(color,'day').ink;
    for (const [part,value] of Object.entries({bg:palette.bg,ink:palette.ink,contrast})) {
      const property = `${variable(key)}-${part}`;
      root.style.setProperty(property,value);properties.push(property);
    }
  }
  applied.set(root,properties);
}
