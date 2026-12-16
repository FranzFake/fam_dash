import { refreshICloudStatus } from './icloud-connection.js';
import { icon } from './icons.js';
import { esc, btn } from './ui.js';
import { connectionHint, reconnectMessage } from './connection-messages.js';

export function iCloudSettingsSection() {
  return `<section class="settings-panel settings-icloud" id="icloud-settings" style="grid-column:1/-1"><div class="settings-panel-title">${icon('cloud')}<h2>iCloud-Kalender</h2></div><div data-settings-icloud aria-busy="true"><p class="hint">Verbindungsstatus wird geprüft …</p></div></section>`;
}
export async function loadICloudSettings(panel) {
  const status = await refreshICloudStatus();
  if (!panel?.isConnected) return;
  const output = panel.querySelector('[data-settings-icloud]');
  const connected = !!status?.connected, configured = !!status?.configured;
  const message = connected ? configured ? 'Verbunden · drei Kalender zugeordnet' : 'Angemeldet · Kalender noch zuordnen' : status?.available ? 'Verbindungsdienst läuft · bei iCloud nicht angemeldet' : 'Der Kalender-Verbindungsdienst ist hier nicht erreichbar.';
  output.innerHTML = `<p class="hint" style="margin-bottom:18px"><strong>${esc(message)}</strong></p>${connected ? `<div class="icloud-mapping">${[['family','Familie'],['oskar','Oskar'],['karl','Karl']].map(([id,name])=>`<p class="hint"><strong>${name}</strong><br>${esc(status.calendars?.find(c=>c.id===status.mapping?.[id])?.name || 'Noch nicht zugeordnet')}</p>`).join('')}</div>` : '<p class="hint" style="margin-bottom:18px">Mit Apple-Account und anwendungsspezifischem Passwort anmelden. Danach Familie, Oskar und Karl zuordnen.</p>'}${btn('icloud-connect',connected ? 'Kalenderzuordnung verwalten' : 'Bei iCloud anmelden', '', 'primary')}`;
  output.setAttribute('aria-busy','false');
  if (status?.saved && !connected) output.querySelector('strong').textContent = reconnectMessage(status);
  const hint = document.createElement('p'); hint.className = 'hint'; hint.textContent = connectionHint(status);
  output.append(hint);
}
