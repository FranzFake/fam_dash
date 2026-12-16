import { store } from './data/store.js';
import { btn, safeUrl } from './ui.js';
import { icon } from './icons.js';
import { initServerRecovery } from './server-recovery.js';
export function navigation(active = 'calendar') {
  const links = [['calendar', 'Kalender', 'index.html'], ['school', 'Stundenpläne', 'stundenplaene.html'], ['notes', 'Notizen', 'index.html#notes'], ['tasks', 'Aufgaben', 'aufgaben.html'], ['rewards', 'Haushalt', 'belohnungen.html'], ['shopping', 'Einkauf', 'einkauf.html']];
  return `<aside class="navigation"><a class="brand" href="./" aria-label="Familienkalender">${icon('home')}<span>familie<span class="brand-dot">.</span></span></a><nav class="nav-main" aria-label="Hauptnavigation">${links.map(([id, title, file]) => `<a class="nav-link ${active === id ? 'active' : ''}" href="./${file}" title="${title}" ${active === id ? 'aria-current="page"' : ''}>${icon(id === 'rewards' ? 'dishes' : id)}<span>${title}</span>${id === 'tasks' ? `<em>${store.data.tasks.filter(t => !t.done).length}</em>` : ''}</a>`).join('')}</nav><div class="nav-bottom">${btn('shell-home', icon('home') + '<span>Haussteuerung</span>' + icon('arrow'), '', 'nav-link', 'Home Assistant öffnen')}${btn('shell-settings', icon('settings') + '<span>Einstellungen</span>', '', 'nav-link', 'Einstellungen')}</div></aside>`;
}
export function settings() { location.href = './einstellungen.html'; }
export function initShell() {
  initServerRecovery();
  const url = new URL(location.href);
  if (url.searchParams.has('design')) { url.searchParams.delete('design'); history.replaceState(null, '', url); }
  document.addEventListener('click', e => { const a = e.target.closest('[data-action]')?.dataset.action; if (a === 'shell-settings') settings(); if (a === 'shell-home') { const raw = store.data.settings.homeUrl, url = safeUrl(raw); if (raw && url) window.open(url, '_blank', 'noopener,noreferrer'); else settings(); } });
}
