import { UI_KEY } from './data/store.js';
import { icon } from './icons.js';
import { applyCalendarColors } from './data/calendar-colors.js';
import { applyHouseholdColors } from './data/household-colors.js';
let saved;
try { saved = JSON.parse(localStorage.getItem(UI_KEY)); } catch {}
let theme = saved?.theme === 'night' ? 'night' : 'day';
let dimmed = false, previousTheme = theme, idleTimer, settings, blockClickUntil = 0;
function apply() {
  document.documentElement.dataset.appearance = theme;
  applyCalendarColors(document.documentElement, settings, theme);
  applyHouseholdColors(document.documentElement, settings, theme);
  document.querySelectorAll('[data-action="theme"]').forEach(b => { b.innerHTML = icon(theme === 'night' ? 'sun' : 'moon'); b.title = b.ariaLabel = theme === 'night' ? 'Zum Tagmodus wechseln' : 'Zum Nachtmodus wechseln'; b.setAttribute('aria-pressed', String(theme === 'night')); });
}
function schedule() { clearTimeout(idleTimer); if (settings?.idle > 0 && !dimmed) idleTimer = setTimeout(() => { if (!document.querySelector('dialog[open]')) dim(); else schedule(); }, settings.idle * 60000); }
function dim() {
  if (dimmed) return;
  dimmed = true; previousTheme = theme; theme = 'night';
  document.documentElement.classList.add('dimming');
  const preview = document.querySelector('dialog[open] input[name="dim"], form[data-form="settings-page"] input[name="dim"]');
  document.documentElement.style.setProperty('--dim-opacity', String(Number(preview?.value ?? settings?.dim ?? 35) / 100));
  apply();
  document.querySelector('#wake-hint').hidden = false;
}
function wake() {
  if (!dimmed) return;
  dimmed = false; theme = previousTheme;
  document.documentElement.classList.remove('dimming');
  document.documentElement.style.setProperty('--dim-opacity', '0');
  apply(); document.querySelector('#wake-hint').hidden = true; schedule();
}
export function initAppearance(getSettings) {
  settings = getSettings(); apply(); schedule();
  new MutationObserver(apply).observe(document.getElementById('app'), { childList: true });
  document.addEventListener('pointerdown', event => { if (dimmed) { wake(); blockClickUntil = performance.now() + 600; event.preventDefault(); event.stopImmediatePropagation(); } else schedule(); }, true);
  document.addEventListener('click', event => {
    if (performance.now() < blockClickUntil) { event.preventDefault(); event.stopImmediatePropagation(); return; }
    const a = event.target.closest('[data-action]')?.dataset.action;
    if (a === 'theme') { theme = theme === 'day' ? 'night' : 'day'; apply(); try { localStorage.setItem(UI_KEY, JSON.stringify({ theme })); } catch {} }
    if (a === 'dim') { dim(); if (document.querySelector('dialog[open]')) document.querySelector('dialog[open]').close(); }
  }, true);
  document.addEventListener('keydown', event => { if (dimmed) { wake(); event.preventDefault(); event.stopImmediatePropagation(); } schedule(); }, true);
  window.addEventListener('family-settings', () => { settings = getSettings(); apply(); schedule(); });
  window.addEventListener('family-data', () => { settings = getSettings(); apply(); schedule(); });
  window.addEventListener('storage', event => { if (event.key === UI_KEY) { try { theme = JSON.parse(event.newValue)?.theme === 'night' ? 'night' : 'day'; apply(); } catch {} } });
  const url = new URL(location.href);
  if (url.searchParams.get('demo') === 'dim') { url.searchParams.delete('demo'); history.replaceState(null, '', url); setTimeout(dim, 400); }
}
