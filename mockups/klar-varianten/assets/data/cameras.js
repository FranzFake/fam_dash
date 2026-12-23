import { apiPath } from './api-path.js';

export async function cameraSettings({ value, token, signal } = {}) {
  const controller = new AbortController(), cancel = () => controller.abort();
  const timeout = setTimeout(cancel, 10000);
  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort', cancel, { once: true });
  try {
    const response = await fetch(apiPath('cameras'), {
      method: value ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
      headers: value ? { 'Content-Type': 'application/json', 'X-Family-Settings-Token': token } : {},
      body: value ? JSON.stringify(value) : undefined,
      signal: controller.signal
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !Array.isArray(result?.cameras) || result.cameras.length !== 2) {
      throw Error(result?.error || 'Kameras konnten nicht geladen werden.');
    }
    return result;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
  }
}
