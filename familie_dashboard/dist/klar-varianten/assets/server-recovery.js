import { apiPath } from './data/api-path.js';
import { createRecoveryState } from './data/server-recovery.js';

let started = false;
export function initServerRecovery() {
  if (started || !/^\/api\/hassio_ingress\//.test(location.pathname)) return;
  started = true;
  const state = createRecoveryState();
  let checking = false, pendingReload = false, banner;
  const canReload = () => {
    const input = document.activeElement;
    const editing = input?.matches('input, textarea, select, [contenteditable="true"]') && !(input.id === 'settings-pin' && !input.value);
    return !document.querySelector('dialog[open], [data-form="settings-page"]') && !editing;
  };
  function show(message, reload = false) {
    if (!banner) {
      banner = document.createElement('div');
      banner.dataset.serverRecovery = '';
      banner.setAttribute('role', 'status');
      banner.style.cssText = 'position:fixed;z-index:15000;bottom:20px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:16px;max-width:90vw;padding:12px 20px;border-radius:14px;background:var(--surface,#fff);color:var(--ink,#252b33);box-shadow:0 4px 28px #0003;font:500 15px system-ui';
      const text = document.createElement('span'), button = document.createElement('button');
      button.type = 'button'; button.textContent = 'Neu laden'; button.addEventListener('click', () => location.reload());
      banner.append(text, button); document.body.append(banner);
    }
    banner.firstElementChild.textContent = message;
    banner.lastElementChild.hidden = !reload;
  }
  async function check() {
    if (checking || document.visibilityState === 'hidden') return;
    checking = true;
    try {
      const response = await fetch(apiPath('runtime'), { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(6000) });
      if (!response.ok) throw Error('Server nicht erreichbar');
      pendingReload = state.received(await response.json()) === 'reload';
      if (pendingReload) {
        if (canReload()) { location.reload(); return; }
        show('Server ist wieder bereit · nach dem Schließen dieser Ansicht wird neu geladen.', true);
      } else { banner?.remove(); banner = null; }
    } catch { state.failed(); pendingReload = false; show('Verbindung zum Dashboard wird wiederhergestellt …'); }
    finally { checking = false; }
  }
  void check();
  setInterval(check, 15000);
  setInterval(() => { if (pendingReload && canReload()) location.reload(); }, 1000);
  window.addEventListener('online', check);
  document.addEventListener('visibilitychange', check);
}
