import { UI_KEY } from './data/store.js';
import { icon } from './icons.js';
import { applyCalendarColors } from './data/calendar-colors.js';
import { applyHouseholdColors } from './data/household-colors.js';
import { applySubjectColors } from './data/subject-colors.js';
import { nightAppearance, nightPalette, NIGHT_PALETTE_KEY } from './data/appearance-preferences.js';
let saved;
try { saved = JSON.parse(localStorage.getItem(UI_KEY)); } catch {}
// The selected theme is persistent. Inactivity only changes the temporary overlay.
let theme = saved?.theme === 'night' ? 'night' : 'day';
let dimmed = false, idleTimer, settings, previewSettings = null, previewSubjectColors = null, blockClickUntil = 0, cachedPalette, restoreFrame;
function apply() {
  const root = document.documentElement, colors = previewSettings ?? settings, palette = nightPalette(colors?.nightDarkness, colors);
  if (!root) return;
  const appearance = dimmed ? 'night' : theme;
  root.dataset.appearance = appearance;
  root.dataset.selectedTheme = theme;
  root.classList.toggle('night-preview', previewSettings !== null);
  for (const [name, value] of Object.entries(palette)) root.style.setProperty('--night-' + name, value);
  // This is only a paint cache; saved app settings remain authoritative.
  if (previewSettings === null) {
    const serialized = JSON.stringify(palette);
    if (serialized !== cachedPalette) { cachedPalette = serialized; try { localStorage.setItem(NIGHT_PALETTE_KEY, serialized); } catch {} }
  }
  const background = appearance === 'night' ? palette.canvas : '#f2f4f8';
  const foreground = appearance === 'night' ? palette.ink : '#202c3d';
  // Keep the native viewport color explicit, also while WebView discards and
  // recreates compositor surfaces after the display has been asleep.
  root.style.backgroundColor = background; root.style.color = foreground;
  root.style.setProperty('--display-pending-canvas',background);
  root.style.colorScheme = appearance === 'night' ? 'dark' : 'light';
  try {
    const frame = window.frameElement;
    if (frame) { frame.style.backgroundColor = background; frame.style.colorScheme = root.style.colorScheme; }
  } catch { /* Standalone/cross-origin embedding needs no parent DOM access. */ }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = background;
  const scheme = document.querySelector('meta[name="color-scheme"]');
  if (scheme) scheme.content = root.style.colorScheme;
  applyCalendarColors(root, settings, appearance, palette.panel);
  applyHouseholdColors(root, settings, appearance, palette.panel);
  applySubjectColors(root, {subjectColors:previewSubjectColors ?? settings?.subjectColors}, appearance, palette.panel);
  document.querySelectorAll('[data-action="theme"]').forEach(button => {
    button.innerHTML = icon(appearance === 'night' ? 'sun' : 'moon');
    button.title = button.ariaLabel = appearance === 'night' ? 'Zum Tagmodus wechseln' : 'Nachtmodus dauerhaft einschalten';
    button.setAttribute('aria-pressed', String(appearance === 'night'));
  });
}
function schedule() { clearTimeout(idleTimer); if (settings?.idle > 0 && !dimmed) idleTimer = setTimeout(() => { if (!document.querySelector('dialog[open]')) dim(); else schedule(); }, settings.idle * 60000); }
function setDimmed(value) {
  if (!document.documentElement) return;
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
function suspendPaint() {
  // Freeze colors before the browser captures a history/resume snapshot.
  if (document.documentElement) document.documentElement.dataset.appearanceBoot = '';
  cancelAnimationFrame(restoreFrame);
}
function restorePaint() {
  const root = document.documentElement;
  if (!root) return;
  suspendPaint();
  apply();
  // Finish a painted frame before enabling intentional color transitions.
  cancelAnimationFrame(restoreFrame);
  restoreFrame = requestAnimationFrame(() => { restoreFrame = requestAnimationFrame(() => { delete root.dataset.appearanceBoot; }); });
}
export function initAppearance(getSettings) {
  settings = getSettings(); restorePaint(); schedule();
  const restore = () => {
    try { const selected = JSON.parse(localStorage.getItem(UI_KEY))?.theme; if (['day', 'night'].includes(selected)) theme = selected; } catch {}
    settings = getSettings(); restorePaint();
  };
  window.addEventListener('pagehide', suspendPaint);
  window.addEventListener('pageshow', restore);
  window.addEventListener('blur', suspendPaint);
  window.addEventListener('focus', restore);
  document.addEventListener('freeze', suspendPaint);
  document.addEventListener('resume', restore);
  document.addEventListener('visibilitychange', () => { if (document.hidden) suspendPaint(); else restore(); });
  new MutationObserver(() => {
    if (!document.querySelector('[name="nightSurface"]')) previewSettings = null;
    if (!document.querySelector('[data-subject-colors]')) previewSubjectColors = null;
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
    if (event.target.matches('form[data-form="settings-page"] [data-night-field]')) {
      previewSettings = nightAppearance({ ...settings, ...previewSettings, [event.target.name]: event.target.value }); apply();
    }
  });
  window.addEventListener('subject-colors-preview', event => { previewSubjectColors = event.detail; apply(); });
  window.addEventListener('family-settings', () => { settings = getSettings(); previewSettings = null; previewSubjectColors = null; apply(); schedule(); });
  window.addEventListener('family-data', () => { settings = getSettings(); apply(); schedule(); });
  window.addEventListener('storage', event => { if (event.key === UI_KEY) { try { theme = JSON.parse(event.newValue)?.theme === 'night' ? 'night' : 'day'; setDimmed(false); } catch {} } });
  const url = new URL(location.href);
  if (url.searchParams.get('demo') === 'dim') { url.searchParams.delete('demo'); history.replaceState(null, '', url); setTimeout(dim, 400); }
}
