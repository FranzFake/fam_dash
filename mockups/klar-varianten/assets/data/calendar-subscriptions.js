import { apiPath } from './api-path.js';
import { settingsAccess } from './settings-access.js';

const endpoint = apiPath('calendar-subscriptions');
const changeChannel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(endpoint) : null;

async function request(path = '', action) {
  const response = await fetch(endpoint + path, {
    method: action ? 'POST' : 'GET',
    credentials: 'same-origin', cache: 'no-store',
    headers: {
      ...(path === '/settings' ? { 'X-Family-Settings-Token': settingsAccess.token } : {}),
      ...(action ? { 'Content-Type': 'application/json' } : {})
    },
    body: action ? JSON.stringify(action) : undefined,
    signal: AbortSignal.timeout(15000)
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw Object.assign(Error(result?.error || 'Kalender-Abos sind gerade nicht erreichbar.'), { status: response.status });
  return result;
}

export const calendarSubscriptions = {
  events: (from, to) => request('?' + new URLSearchParams({ from, to })),
  settings: () => request('/settings'),
  async change(action) {
    const result = await request('/settings', action);
    changeChannel?.postMessage('changed');
    return result;
  },
  onChange(listener) { changeChannel?.addEventListener('message', listener); }
};
