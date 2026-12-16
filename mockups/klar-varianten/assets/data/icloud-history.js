const KEY = 'family-dashboard:icloud-configured:v1';
let configured = false;
try { configured = localStorage.getItem(KEY) === '1'; } catch {}
export const wasICloudConfigured = () => configured;
export function rememberICloudConfigured(value) {
  configured = value;
  try { if (value) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch {}
}
