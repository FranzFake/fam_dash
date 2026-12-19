import { UI_KEY } from './data/store.js';
import { icon } from './icons.js';
import { applyCalendarColors } from './data/calendar-colors.js';
import { applyHouseholdColors } from './data/household-colors.js';
import { nightDarkness, nightPalette } from './data/appearance-preferences.js';
let saved;
try { saved = JSON.parse(localStorage.getItem(UI_KEY)); } catch {}
// The selected theme is persistent. Inactivity only changes the temporary overlay.
let theme = saved?.theme === 'night' ? 'night' : 'day';
let dimmed = false, idleTimer, settings, previewDarkness = null, blockClickUntil = 0;
function apply() {
  const root = document.documentElement, palette = nightPalette(previewDarkness ?? settings?.nightDarkness);
  const appearance = dimmed ? 'night' : theme;
  root.dataset.appearance = appearance;
  root.dataset.selectedTheme = theme;
  root.classList.toggle('night-preview', previewDarkness !== null);
  for (const [name, value] of Object.entries(palette)) root.style.setProperty('--night-' + name, value);
  applyCalendarColors(root, settings, appearance, palette.panel);
  applyHouseholdColors(root, settings, appearance, palette.panel);
  document.querySelectorAll('[data-action="theme"]').forEach(button => {
    button.innerHTML = icon(appearance === 'night' ? 'sun' : 'moon');
    button.title = button.ariaLabel = appearance === 'night' ? 'Zum Tagmodus wechseln' : 'Nachtmodus dauerhaft einschalten';
    button.setAttribute('aria-pressed', String(appearance === 'night'));
  });
}
function schedule() { clearTimeout(idleTimer); if (settings?.idle > 0 && !dimmed) idleTimer = setTimeout(() => { if (!document.querySelector('dialog[open]')) dim(); else schedule(); }, settings.idle * 60000); }
function setDimmed(value) {
  dimmed = value;
  document.documentElement.classList.toggle('dimming', value);
  const preview = document.querySelector('form[data-form="settings-page"] input[name="dim"]');
  const opacity = value ? Number(preview?.value ?? settings?.dim ?? 35) / 100 : 0;
  document.documentElement.style.setProperty('--dim-opacity', String(opacity));
  const hint = document.querySelector('#wake-hint');
  if (hint) { hint.hidden = !value; hint.textContent = 'Bei Inaktivität abgedunkelt · Berühren zum Aufhellen'; }
  apply(); schedule();
}
function dim() { if (!dimmed) setDimmed(true); }
function wake() { if (dimmed) setDimmed(false); }
export function initAppearance(getSettings) {
  settings = getSettings(); apply(); schedule();
  new MutationObserver(() => {
    if (!document.querySelector('[name="nightDarkness"]')) previewDarkness = null;
    apply();
  }).observe(document.getElementById('app'), { childList: true });
  document.addEventListener('pointerdown', event => { if (dimmed && !event.target.closest('[data-action="theme"]')) { wake(); blockClickUntil = performance.now() + 600; event.preventDefault(); event.stopImmediatePropagation(); } else schedule(); }, true);
  document.addEventListener('click', event => {
    if (performance.now() < blockClickUntil) { event.preventDefault(); event.stopImmediatePropagation(); return; }
    const a = event.target.closest('[data-action]')?.dataset.action;
    if (a === 'theme') { theme = document.documentElement.dataset.appearance === 'night' ? 'day' : 'night'; setDimmed(false); try { localStorage.setItem(UI_KEY, JSON.stringify({ theme })); } catch {} }
    if (a === 'dim') { dim(); if (document.querySelector('dialog[open]')) document.querySelector('dialog[open]').close(); }
  }, true);
  document.addEventListener('keydown', event => {
    const toggle = event.target.closest('[data-action="theme"]') && ['Enter', ' '].includes(event.key);
    if (dimmed && !toggle) { wake(); event.preventDefault(); event.stopImmediatePropagation(); } schedule();
  }, true);
  document.addEventListener('input', event => {
    if (event.target.matches('form[data-form="settings-page"] [name="nightDarkness"]')) {
      previewDarkness = nightDarkness(event.target.value); apply();
    }
  });
  window.addEventListener('family-settings', () => { settings = getSettings(); previewDarkness = null; apply(); schedule(); });
  window.addEventListener('family-data', () => { settings = getSettings(); apply(); schedule(); });
  window.addEventListener('storage', event => { if (event.key === UI_KEY) { try { theme = JSON.parse(event.newValue)?.theme === 'night' ? 'night' : 'day'; setDimmed(false); } catch {} } });
  const url = new URL(location.href);
  if (url.searchParams.get('demo') === 'dim') { url.searchParams.delete('demo'); history.replaceState(null, '', url); setTimeout(dim, 400); }
}
