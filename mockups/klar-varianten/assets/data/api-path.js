// Resolve from this module so both /local/familie/ and HA Ingress retain their prefix.
export function apiPath(service, moduleUrl = import.meta.url) {
  const url = new URL('../../../api/', moduleUrl);
  return (url.protocol === 'file:' ? '/local/familie/api/' : url.pathname) + service;
}
