import { store, organizerStatus } from './data/store.js';
import { btn, safeUrl, toast } from './ui.js';
import { icon } from './icons.js';
import { initServerRecovery } from './server-recovery.js';
import { initWebUntisNotices } from './webuntis-notices.js';
import { deactivateDisplay } from './display-lock.js';
import { initPageNavigation, navigateApp } from './page-navigation.js';
import { initPhotoNotifications } from './photo-notifications.js';
import { initAlexaRadio, radioButtons } from './alexa-radio.js';
export function navigation(active = 'calendar') {
  const links = [['calendar', 'Kalender', 'index.html'], ['school', 'Stundenpläne', 'stundenplaene.html'], ['notes', 'Notizen', 'notizen.html'], ['tasks', 'Aufgaben', 'aufgaben.html'], ['rewards', 'Haushalt', 'belohnungen.html'], ['shopping', 'Einkauf', 'einkauf.html'], ['camera', 'Kamera', 'kamera.html'], ['apps', 'Apps', 'apps.html']];
  return `<aside class="navigation"><a class="brand" href="./" aria-label="Familienkalender">${icon('home')}<span>familie<span class="brand-dot">.</span></span></a><nav class="nav-main" aria-label="Hauptnavigation">${links.map(([id, title, file]) => `<a class="nav-link ${active === id ? 'active' : ''}" href="./${file}" title="${title}" ${active === id ? 'aria-current="page"' : ''}>${icon(id === 'rewards' ? 'dishes' : id === 'apps' ? 'grid' : id)}<span>${title}</span>${id === 'tasks' ? `<em>${store.data.tasks.filter(t => !t.done).length}</em>` : ''}</a>`).join('')}</nav><div class="nav-bottom">${radioButtons()}${btn('shell-deactivate', icon('power') + '<span>Deaktivieren</span>', '', 'nav-link', 'Display ausschalten und mit PIN sperren')}${btn('shell-home', icon('home') + '<span>Haussteuerung</span>' + icon('arrow'), '', 'nav-link', 'Home Assistant öffnen')}${btn('shell-settings', icon('settings') + '<span>Einstellungen</span>', '', 'nav-link', 'Einstellungen')}</div></aside>`;
}
export function settings() { navigateApp('./einstellungen.html'); }
export function initShell() {
  initPageNavigation();
  initAlexaRadio();
  if (!(window.parent !== window && window.frameElement?.hasAttribute('data-dashboard-page'))) initPhotoNotifications();
  initServerRecovery();
  initWebUntisNotices();
  window.addEventListener('display-lock-error',event => toast(event.detail));
  document.addEventListener('click',event => {if (event.target.closest('[data-action="shell-deactivate"]')) void deactivateDisplay();});
  const showStorageStatus = () => {
    let status = document.getElementById('app-content-status');
    if (!status) {status = document.createElement('p');status.id = 'app-content-status';status.className = 'app-content-status';status.setAttribute('role','status');document.body.append(status);}
    const state = organizerStatus();status.hidden = state.available;
    status.textContent = state.error || 'App-Speicher nicht erreichbar. Einträge können erst mit Verbindung geladen und gespeichert werden.';
  };
  window.addEventListener('organizer-status',showStorageStatus);showStorageStatus();
  const url = new URL(location.href);
  if (url.searchParams.has('design')) { url.searchParams.delete('design'); history.replaceState(null, '', url); }
  document.addEventListener('click', e => { const a = e.target.closest('[data-action]')?.dataset.action; if (a === 'shell-settings') settings(); if (a === 'shell-home') { const raw = store.data.settings.homeUrl, url = safeUrl(raw); if (raw && url) window.open(url, '_blank', 'noopener,noreferrer'); else settings(); } });
}
