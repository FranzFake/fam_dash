const mobileServices = new Set(['settings','organizer','ha-shopping']);
export const isMobilePage = () => globalThis.document?.documentElement?.classList?.contains?.('mobile-page') === true;

// Resolve from this module so both /local/familie/ and HA Ingress retain their prefix.
export function apiPath(service, moduleUrl = import.meta.url) {
  const url = new URL('../../../api/', moduleUrl);
  const scope = mobileServices.has(service) && isMobilePage() ? 'mobile/' : '';
  return (url.protocol === 'file:' ? '/local/familie/api/' : url.pathname) + scope + service;
}
