// One login at a time per provider. Invalid credentials pause retries until a new login.
export function createAutoReconnect({ saved, connected, restore, now = Date.now }) {
  let pending = null, epoch = 0, failures = 0, retryAt = 0, loginRequired = false;
  const state = () => ({ saved: !!saved(), reconnecting: !!pending, loginRequired, retryAt: retryAt ? new Date(retryAt).toISOString() : null });
  function reset() { epoch++; pending = null; failures = 0; retryAt = 0; loginRequired = false; }
  function failed(error) {
    if ([400, 401, 403, 422].includes(error.status)) { loginRequired = true; retryAt = 0; }
    else { retryAt = now() + Math.min(600000, 15000 * 2 ** Math.min(failures++, 6)); }
  }
  async function ensure() {
    if (pending) return pending;
    if (connected() || !saved() || loginRequired || now() < retryAt) return false;
    const current = epoch;
    pending = (async () => {
      try { await restore(() => epoch === current); if (epoch !== current) return false; failures = 0; retryAt = 0; return connected(); }
      catch (error) { if (epoch === current) failed(error); return false; }
      finally { if (epoch === current) pending = null; }
    })();
    return pending;
  }
  return { ensure, reset, failed, state };
}
