const SUPERVISOR_IP = '172.30.32.2';
const prefixPattern = /^\/api\/hassio_ingress\/[A-Za-z0-9_-]+\/?$/;

// Never trust forwarding headers from arbitrary network clients.
export function authorizeIngress(req, { supervisorIp = SUPERVISOR_IP } = {}) {
  const remote = req.socket?.remoteAddress?.replace(/^::ffff:/, '');
  if (remote !== supervisorIp) return false;
  // The original header is supplied by older HA releases; the new name works from 2026.12.
  // We validate the prefix only. Client URLs resolve themselves relative to their modules.
  const prefix = req.headers['x-ingress-path'] || req.headers['x-forwarded-prefix'];
  if (typeof prefix !== 'string' || !prefixPattern.test(prefix)) return false;
  if (['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) return false;
  const origin = req.headers.origin;
  if (!['GET', 'HEAD'].includes(req.method) && !origin) return false;
  if (origin) {
    const host = req.headers['x-forwarded-host'], protocol = req.headers['x-forwarded-proto'];
    if (typeof host !== 'string' || !['http', 'https'].includes(protocol)) return false;
    try {
      const expected = new URL(`${protocol}://${host}`);
      if (expected.host !== host || expected.username || expected.password || origin !== expected.origin) return false;
    } catch { return false; }
  }
  return true;
}

export function localApiHeaders(headers) {
  // Called after the Ingress or direct access gate. Preserve the local API checks.
  return { ...headers, host: '127.0.0.1:8099', ...(headers.origin ? { origin: 'http://127.0.0.1:8099' } : {}) };
}
