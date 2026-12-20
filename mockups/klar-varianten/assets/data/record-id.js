let sequence = 0;

// Identifiers for app records, never credentials or access tokens.
export function recordId() {
  const source = globalThis.crypto;
  if (typeof source?.randomUUID === 'function') return source.randomUUID();
  // randomUUID requires a secure context; getRandomValues also works on local HTTP.
  if (typeof source?.getRandomValues === 'function') {
    const values = source.getRandomValues(new Uint32Array(4));
    return 'item-' + Array.from(values,value => value.toString(16).padStart(8,'0')).join('');
  }
  return `item-${Date.now().toString(36)}-${++sequence}-${Math.random().toString(36).slice(2)}`;
}
